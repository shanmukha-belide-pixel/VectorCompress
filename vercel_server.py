"""Lightweight HTTP server for running VectorCompress directly on Vercel."""
from collections import OrderedDict
import base64
import json
import mimetypes
import os
from pathlib import Path
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit

import numpy as np
from threadpoolctl import threadpool_limits

from modules.league import handle as league_handle
from modules.studio import Studio
from modules.svd_compression import decompose

ROOT = Path(__file__).resolve().parent
FRONTEND = ROOT / "frontend"
SAMPLE_PATH = ROOT / "assets" / "sample_image.png"
MAX_BODY = 20 * 1024 * 1024  # 20 MiB to cover base64-encoded 12 MiB uploads
MAX_SESSIONS = 24
MAX_SVD_CACHE = 3

mimetypes.add_type("font/woff2", ".woff2")
mimetypes.add_type("image/svg+xml", ".svg")
mimetypes.add_type("application/javascript", ".js")

_lock = threading.RLock()
_svd_cache: OrderedDict[tuple, object] = OrderedDict()
_sessions: OrderedDict[str, dict] = OrderedDict()


def _cached_svd(shape, pixels: bytes):
    key = (shape, pixels)
    with _lock:
        if key in _svd_cache:
            _svd_cache.move_to_end(key)
            return _svd_cache[key]
    result = decompose(np.frombuffer(pixels, dtype=np.uint8).reshape(shape))
    with _lock:
        _svd_cache[key] = result
        _svd_cache.move_to_end(key)
        while len(_svd_cache) > MAX_SVD_CACHE:
            _svd_cache.popitem(last=False)
    return result


def _create_studio(data: bytes | None = None, name: str = "Alpine Lake.png") -> Studio:
    if data is None:
        data = SAMPLE_PATH.read_bytes()
    return Studio(data, name, lambda a: _cached_svd(a.shape, a.tobytes()))


def _get_session(session_id: str) -> dict:
    with _lock:
        state = _sessions.get(session_id)
        if state is not None:
            _sessions.move_to_end(session_id)
            return state
    model = _create_studio()
    state = {"model": model, "last_id": "", "reply": {}}
    with _lock:
        _sessions[session_id] = state
        _sessions.move_to_end(session_id)
        while len(_sessions) > MAX_SESSIONS:
            _sessions.popitem(last=False)
    return state


def _handle_event(payload: dict) -> dict:
    session_id = str(payload.get("session_id") or "default")[:64]
    event = payload.get("event")
    with threadpool_limits(limits=2, user_api="blas"):
        state = _get_session(session_id)
        if event and event.get("id") != state["last_id"]:
            state["last_id"] = event["id"]
            action = event.get("action")
            state["reply"] = {}
            try:
                if action == "league":
                    state["reply"] = league_handle(state, event)
                elif action == "sample":
                    state["model"] = _create_studio()
                elif action == "upload":
                    raw = base64.b64decode(event["data"], validate=True)
                    state["model"] = _create_studio(raw, event["name"])
                elif action == "init":
                    state["reply"] = {}
                else:
                    state["reply"] = state["model"].dispatch(event)
            except Exception as exc:
                msg = str(exc) if isinstance(exc, ValueError) else "Unable to process this input."
                if action == "upload" and not isinstance(exc, ValueError):
                    msg = "Cannot read that file. Select a valid PNG, JPG or VectorCompress NPZ."
                state["reply"] = {"error": msg[:200]}
        model: Studio = state["model"]
        return {
            "live_url": "",
            "info": model.info,
            "current": model.current,
            "reply": state["reply"],
            "ack": state["last_id"],
        }


class Handler(BaseHTTPRequestHandler):
    def log_message(self, format, *args):  # noqa: A002
        return

    def _send_json(self, status: int, body: dict):
        data = json.dumps(body, separators=(",", ":")).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        path = urlsplit(self.path).path
        if path in ("/health", "/_stcore/health"):
            raw = b"ok"
            self.send_response(200)
            self.send_header("Content-Type", "text/plain; charset=utf-8")
            self.send_header("Content-Length", str(len(raw)))
            self.end_headers()
            self.wfile.write(raw)
            return

        rel = "index.html" if path in ("", "/") else path.lstrip("/")
        target = (FRONTEND / rel).resolve()
        if not str(target).startswith(str(FRONTEND.resolve())) or not target.is_file():
            self.send_response(404)
            self.send_header("Content-Type", "text/plain; charset=utf-8")
            self.end_headers()
            self.wfile.write(b"Not found")
            return

        content_type = mimetypes.guess_type(str(target))[0] or "application/octet-stream"
        data = target.read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", content_type)
        if rel.endswith(".html"):
            self.send_header("Cache-Control", "no-cache")
        else:
            self.send_header("Cache-Control", "public, max-age=86400")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_POST(self):
        path = urlsplit(self.path).path
        if path != "/api/event":
            self._send_json(404, {"error": "Not found"})
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            self._send_json(400, {"error": "Invalid Content-Length"})
            return
        if length < 0 or length > MAX_BODY:
            self._send_json(413, {"error": "Payload too large"})
            return
        try:
            payload = json.loads(self.rfile.read(length) or b"{}")
        except json.JSONDecodeError:
            self._send_json(400, {"error": "Invalid JSON"})
            return
        try:
            response = _handle_event(payload)
        except Exception:
            self._send_json(500, {"error": "Unable to process request."})
            return
        self._send_json(200, response)


def main():
    port = int(os.environ.get("PORT", "80"))
    # Warm the sample SVD before serving so the first visitor responds immediately.
    try:
        _get_session("warmup")
    except Exception:
        pass
    server = ThreadingHTTPServer(("0.0.0.0", port), Handler)
    print(f"VectorCompress listening on 0.0.0.0:{port}", flush=True)
    server.serve_forever()


if __name__ == "__main__":
    main()
