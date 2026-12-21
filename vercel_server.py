"""Lightweight HTTP server for running VectorCompress directly on Vercel."""
from collections import OrderedDict
import base64
import json
import mimetypes
import os
import pickle
import re
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

ROOT = Path(__file__).resolve().parent
FRONTEND = ROOT / "frontend"
SAMPLE_PATH = ROOT / "assets" / "sample_image.png"
CACHE_DIR = ROOT / ".cache"
INIT_CACHE_PATH = CACHE_DIR / "init_payload.json"
SAMPLE_SVD_PATH = CACHE_DIR / "sample_svd.pkl"
MAX_BODY = 20 * 1024 * 1024  # 20 MiB to cover base64-encoded 12 MiB uploads
MAX_SESSIONS = 24
MAX_SVD_CACHE = 3
ROOM_PATH = re.compile(r"/rooms/([a-zA-Z0-9_-]{14,32})/(events|best)?")

mimetypes.add_type("font/woff2", ".woff2")
mimetypes.add_type("image/svg+xml", ".svg")
mimetypes.add_type("application/javascript", ".js")

_lock = threading.RLock()
_svd_cache: OrderedDict[tuple, object] = OrderedDict()
_sessions: OrderedDict[str, dict] = OrderedDict()
_static_cache: dict[str, tuple[str, bytes]] = {}
_init_bytes: bytes | None = None
_sample_svd: tuple | None = None
_deps = None
_room_deps = None


def _load_deps():
    global _deps
    if _deps is None:
        import numpy as np
        from threadpoolctl import threadpool_limits
        from modules.league import handle as league_handle
        from modules.studio import Studio
        from modules.svd_compression import decompose

        _deps = (np, threadpool_limits, league_handle, Studio, decompose)
    return _deps


def _load_room_deps():
    global _room_deps
    if _room_deps is None:
        from modules import web_rooms

        _room_deps = web_rooms
    return _room_deps


def _get_sample_svd():
    global _sample_svd
    if _sample_svd is not None:
        return _sample_svd
    if SAMPLE_SVD_PATH.is_file():
        try:
            with SAMPLE_SVD_PATH.open("rb") as fh:
                _sample_svd = pickle.load(fh)
                return _sample_svd
        except Exception:
            pass
    return None


def _cached_svd(shape, pixels: bytes):
    np, _, _, _, decompose = _load_deps()
    key = (shape, pixels)
    with _lock:
        if key in _svd_cache:
            _svd_cache.move_to_end(key)
            return _svd_cache[key]
    precomputed = _get_sample_svd()
    if precomputed and precomputed[0] == key:
        result = precomputed[1]
    else:
        result = decompose(np.frombuffer(pixels, dtype=np.uint8).reshape(shape))
    with _lock:
        _svd_cache[key] = result
        _svd_cache.move_to_end(key)
        while len(_svd_cache) > MAX_SVD_CACHE:
            _svd_cache.popitem(last=False)
    return result


def _create_studio(data: bytes | None = None, name: str = "Alpine Lake.png"):
    _, _, _, Studio, _ = _load_deps()
    if data is None:
        data = SAMPLE_PATH.read_bytes()
    return Studio(data, name, lambda a: _cached_svd(a.shape, a.tobytes()))


def _init_payload_bytes() -> bytes:
    global _init_bytes
    if _init_bytes is not None:
        return _init_bytes
    if INIT_CACHE_PATH.is_file():
        _init_bytes = INIT_CACHE_PATH.read_bytes()
        return _init_bytes
    _, threadpool_limits, _, _, _ = _load_deps()
    with threadpool_limits(limits=2, user_api="blas"):
        model = _create_studio()
        info = dict(model.info, imageId="sample")
        body = {
            "live_url": "",
            "info": info,
            "current": model.current,
            "reply": {},
            "ack": "",
        }
        _init_bytes = json.dumps(body, separators=(",", ":")).encode("utf-8")
    return _init_bytes


def prebuild():
    """Precompute sample SVD and initial response during Docker image build."""
    _, threadpool_limits, _, Studio, decompose = _load_deps()
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    with threadpool_limits(limits=2, user_api="blas"):
        data = SAMPLE_PATH.read_bytes()
        saved_svd = None

        def grab_svd(a):
            nonlocal saved_svd
            saved_svd = ((a.shape, a.tobytes()), decompose(a))
            return saved_svd[1]

        model = Studio(data, "Alpine Lake.png", grab_svd)
        if saved_svd is not None:
            with SAMPLE_SVD_PATH.open("wb") as fh:
                pickle.dump(saved_svd, fh, protocol=pickle.HIGHEST_PROTOCOL)
        info = dict(model.info, imageId="sample")
        body = {
            "live_url": "",
            "info": info,
            "current": model.current,
            "reply": {},
            "ack": "",
        }
        INIT_CACHE_PATH.write_bytes(
            json.dumps(body, separators=(",", ":")).encode("utf-8")
        )
    print(f"Prebuilt {INIT_CACHE_PATH.name} ({INIT_CACHE_PATH.stat().st_size} bytes)", flush=True)


def _owner(token: str) -> bool:
    with _lock:
        if any(s["host"] == token for s in _sessions.values()):
            return True
    if _room_deps is None:
        return False
    return _room_deps.active_host(token)


def _get_session(session_id: str) -> dict:
    web_rooms = _load_room_deps()
    with _lock:
        state = _sessions.get(session_id)
        if state is not None:
            _sessions.move_to_end(session_id)
            return state
    model = _create_studio()
    state = {
        "model": model,
        "last_id": "",
        "reply": {},
        "host": web_rooms.new_host(),
        "image_id": "sample",
    }
    with _lock:
        existing = _sessions.get(session_id)
        if existing is not None:
            _sessions.move_to_end(session_id)
            return existing
        _sessions[session_id] = state
        _sessions.move_to_end(session_id)
        while len(_sessions) > MAX_SESSIONS:
            _sessions.popitem(last=False)
    return state


def _handle_event(payload: dict) -> tuple[int, dict]:
    session_id = str(payload.get("session_id") or "default")[:64]
    event = payload.get("event")
    if not event:
        return 200, json.loads(_init_payload_bytes())

    _, threadpool_limits, league_handle, _, _ = _load_deps()
    with threadpool_limits(limits=2, user_api="blas"):
        state = _get_session(session_id)
        action = event.get("action")
        req_image = event.get("imageId")
        if (
            req_image
            and req_image != "sample"
            and req_image != state["image_id"]
            and action not in ("upload", "sample", "league", "room_host", "init")
        ):
            return 409, {"needUpload": True}

        if action == "room_host":
            return 200, {"live_url": "/rooms/" + state["host"] + "/"}

        send_info = False
        send_current = False
        if event.get("id") != state["last_id"]:
            state["last_id"] = event["id"]
            state["reply"] = {}
            try:
                if action == "league":
                    state["reply"] = league_handle(state, event)
                elif action == "sample":
                    state["model"] = _create_studio()
                    state["image_id"] = "sample"
                    send_info = send_current = True
                elif action == "upload":
                    raw = base64.b64decode(event["data"], validate=True)
                    state["model"] = _create_studio(raw, event["name"])
                    state["image_id"] = "u-" + str(event["id"])
                    send_info = send_current = True
                elif action == "init":
                    send_info = send_current = True
                else:
                    state["reply"] = state["model"].dispatch(event)
                    if action in ("rank", "recommend"):
                        send_current = True
            except Exception as exc:
                msg = str(exc) if isinstance(exc, ValueError) else "Unable to process this input."
                if action == "upload" and not isinstance(exc, ValueError):
                    msg = "Cannot read that file. Select a valid PNG, JPG or VectorCompress NPZ."
                state["reply"] = {"error": msg[:200]}

        model = state["model"]
        response = {
            "live_url": "/rooms/" + state["host"] + "/",
            "reply": state["reply"],
            "ack": state["last_id"],
        }
        if send_info:
            response["info"] = dict(model.info, imageId=state["image_id"])
        if send_current:
            response["current"] = model.current
        return 200, response


_ROOM_CLOSED_HTML = (
    "<!doctype html><html lang='en'><head><meta charset='utf-8'>"
    "<meta name='viewport' content='width=device-width,initial-scale=1'>"
    "<title>VectorCompress · Room closed</title>"
    "<style>body{margin:0;min-height:100dvh;display:grid;place-items:center;"
    "font:15px/1.5 system-ui,sans-serif;background:#f5f6fc;color:#161a32;padding:24px}"
    "main{max-width:420px;background:#fff;border:1px solid #e2e5f0;border-radius:16px;"
    "padding:24px;text-align:center}a{display:inline-block;margin-top:12px;padding:10px 18px;"
    "border-radius:99px;background:#6041dc;color:#fff;text-decoration:none;font-weight:600}"
    "</style></head><body><main><h1>Room unavailable</h1>"
    "<p>This live room ended or moved on the cloud server. Ask your host to open a room or play solo on VectorCompress.</p>"
    "<a href='/'>Open VectorCompress</a></main></body></html>"
).encode("utf-8")


class Handler(BaseHTTPRequestHandler):
    def log_message(self, format, *args):  # noqa: A002
        return

    def _send_bytes(self, status: int, content_type: str, data: bytes, cache_control: str):
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Cache-Control", cache_control)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def _send_json(self, status: int, body: dict):
        data = json.dumps(body, separators=(",", ":")).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        path = urlsplit(self.path).path
        if path in ("/health", "/_stcore/health"):
            self._send_bytes(200, "text/plain; charset=utf-8", b"ok", "no-store")
            return
        if path == "/favicon.ico":
            icon = ROOT / "assets" / "app-icon.png"
            if icon.is_file():
                self._send_bytes(
                    200,
                    "image/png",
                    icon.read_bytes(),
                    "public, max-age=86400, s-maxage=604800",
                )
                return
            self._send_bytes(204, "text/plain", b"", "public, max-age=86400")
            return

        if path == "/api/init":
            try:
                data = _init_payload_bytes()
            except Exception:
                self._send_json(500, {"error": "Unable to initialize sample image."})
                return
            self._send_bytes(
                200,
                "application/json; charset=utf-8",
                data,
                "public, max-age=3600, s-maxage=86400",
            )
            return

        match = ROOM_PATH.fullmatch(path)
        if match:
            token, action = match.groups()
            owner = _owner(token)
            if _room_deps is None and not owner:
                self._send_bytes(404, "text/html; charset=utf-8", _ROOM_CLOSED_HTML, "no-store")
                return
            web_rooms = _load_room_deps()
            if owner and action == "best":
                code = parse_qs(urlsplit(self.path).query).get("code", [""])[0]
                try:
                    self._send_json(200, web_rooms.scores(code))
                except ValueError as exc:
                    self._send_json(400, {"error": str(exc)})
                return
            page = None if action else web_rooms.page(token, owner)
            if not page:
                self.send_response(404)
                self.send_header("Content-Type", "text/html; charset=utf-8")
                self.send_header("Cache-Control", "no-store")
                self.send_header("Content-Length", str(len(_ROOM_CLOSED_HTML)))
                self.end_headers()
                self.wfile.write(_ROOM_CLOSED_HTML)
                return
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Robots-Tag", "noindex, nofollow")
            self.send_header("Referrer-Policy", "no-referrer")
            self.send_header("Content-Security-Policy", "frame-ancestors 'self'")
            self.send_header("Content-Length", str(len(page)))
            self.end_headers()
            self.wfile.write(page)
            return

        rel = "index.html" if path in ("", "/") else path.lstrip("/")
        cached = _static_cache.get(rel)
        if cached is None:
            target = (FRONTEND / rel).resolve()
            if not target.is_relative_to(FRONTEND.resolve()) or not target.is_file():
                self._send_bytes(404, "text/plain; charset=utf-8", b"Not found", "no-store")
                return
            content_type = mimetypes.guess_type(str(target))[0] or "application/octet-stream"
            data = target.read_bytes()
            if len(data) <= 6_000_000:
                _static_cache[rel] = (content_type, data)
        else:
            content_type, data = cached

        cache_control = (
            "public, max-age=60, s-maxage=300"
            if rel.endswith(".html")
            else "public, max-age=86400, s-maxage=604800"
        )
        self._send_bytes(200, content_type, data, cache_control)

    def do_POST(self):
        path = urlsplit(self.path).path
        room = ROOM_PATH.fullmatch(path)
        if path != "/api/event" and not (room and room[2] == "events"):
            self._send_json(404, {"error": "Not found"})
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            self._send_json(400, {"error": "Invalid Content-Length"})
            return
        if length < 0 or length > (2048 if room else MAX_BODY):
            self._send_json(413, {"error": "Payload too large"})
            return
        try:
            payload = json.loads(self.rfile.read(length) or b"{}")
        except json.JSONDecodeError:
            self._send_json(400, {"error": "Invalid JSON"})
            return
        if room:
            if _room_deps is None and not _owner(room[1]):
                self._send_json(200, {"phase": "closed"})
                return
            web_rooms = _load_room_deps()
            origin = self.headers.get("Origin", "")
            host_hdr = self.headers.get("Host", "")
            if (
                origin not in ("https://" + host_hdr, "http://" + host_hdr)
                or self.headers.get_content_type() != "application/json"
                or not isinstance(payload, dict)
            ):
                self._send_json(403, {"error": "Invalid game request."})
                return
            try:
                self._send_json(200, web_rooms.event(room[1], _owner(room[1]), payload, origin))
            except ValueError as exc:
                self._send_json(200, {"error": str(exc)})
            return
        try:
            status, response = _handle_event(payload)
        except Exception:
            self._send_json(500, {"error": "Unable to process request."})
            return
        self._send_json(status, response)


def main():
    if "--prebuild" in sys.argv:
        prebuild()
        return
    port = int(os.environ.get("PORT", "80"))
    if INIT_CACHE_PATH.is_file():
        global _init_bytes
        _init_bytes = INIT_CACHE_PATH.read_bytes()
    server = ThreadingHTTPServer(("0.0.0.0", port), Handler)
    print(f"VectorCompress listening on 0.0.0.0:{port}", flush=True)
    server.serve_forever()


if __name__ == "__main__":
    main()
