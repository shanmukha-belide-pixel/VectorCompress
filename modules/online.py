"""Temporary HTTPS access to the player listener, never to the Studio."""
import atexit
import hashlib
import json
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import threading
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
VERSION = "2026.12.2"
DOWNLOAD = ("https://github.com/cloudflare/cloudflared/releases/download/"
            + VERSION + "/cloudflared-windows-amd64.exe")
DIGEST = "6957105acaf646bd45a85f651057bde93738a7124dc41d6324f8abfe530a7264"
URL = re.compile(r"https://[a-z0-9-]+[.]trycloudflare[.]com\b")
INSTALL_LOCK = threading.Lock()


def verified(path):
    digest = hashlib.sha256()
    with path.open("rb") as binary:
        for chunk in iter(lambda: binary.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest() == DIGEST


def client():
    """Reuse an installed client, or cache a verified Windows x64 release."""
    installed = shutil.which("cloudflared")
    if installed:
        return installed
    if sys.platform != "win32":
        raise RuntimeError("Install cloudflared on the laptop, then retry.")
    path = ROOT / ".local" / ("cloudflared-" + VERSION + ".exe")
    with INSTALL_LOCK:
        if path.is_file() and verified(path):
            return str(path)
        path.parent.mkdir(exist_ok=True)
        with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as temp:
            saved = Path(temp.name)
        try:
            with urlopen(DOWNLOAD, timeout=30) as src, saved.open("wb") as dest:
                shutil.copyfileobj(src, dest)
            if not verified(saved):
                raise RuntimeError("Could not verify the Cloudflare download. Please retry.")
            saved.replace(path)
        finally:
            saved.unlink(missing_ok=True)
    return str(path)


class Online:
    """Start and validate a short-lived player link outside the room lock."""
    def __init__(self, server, token):
        self.server = server
        self.token = token
        self.origin = ""
        self.link = ""
        self.message = "Preparing the mobile link…"
        self.phase = "connecting"
        self.done = threading.Event()
        self.process = None
        self.guard = threading.Lock()
        atexit.register(self.close)
        threading.Thread(target=self.run, daemon=True).start()

    def close(self):
        self.done.set()
        atexit.unregister(self.close)
        with self.guard:
            self.origin = ""
            if self.process and self.process.poll() is None:
                try:
                    self.process.terminate()
                    self.process.wait(timeout=1)
                except subprocess.TimeoutExpired:
                    self.process.kill()
                except OSError:
                    pass

    def check(self, origin):
        """Wait for public DNS and test the same origin and POST used by a phone."""
        target = origin + "/" + self.token + "/"
        # Avoid caching a negative DNS result while the new hostname propagates.
        if self.done.wait(5):
            return
        while not self.done.is_set() and self.phase == "connecting":
            try:
                with urlopen(target, timeout=5) as page:
                    if b'data-role="player"' not in page.read(8192):
                        raise ValueError("Unexpected player page")
                req = Request(target + "events", data=b'{"op":"state"}',
                              headers={"Content-Type":"application/json", "Origin":origin})
                with urlopen(req, timeout=5) as response:
                    payload = json.load(response)
                if payload.get("phase") in ("lobby","countdown","play","pause","finished"):
                    with self.guard:
                        if not self.done.is_set() and self.phase == "connecting":
                            self.link = target
                            self.message = ""
                            self.phase = "online"
                    return
            except (OSError, ValueError):
                pass
            self.done.wait(1.25)

    def fail(self, message):
        if not self.done.is_set():
            self.message = message
            self.phase = "failed"
            self.close()

    def run(self):
        try:
            program = client()
            with self.guard:
                if self.done.is_set():
                    return
                self.message = "Connecting to Cloudflare…"
                address = "http://127.0.0.1:" + str(self.server.server_port)
                self.process = subprocess.Popen(
                    [program, "tunnel", "--no-autoupdate", "--url", address],
                    stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                    creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
                    text=True, errors="replace")
            watchdog = threading.Timer(125, self.expire)
            watchdog.daemon = True
            watchdog.start()
            try:
                with self.process.stdout as lines:
                    for line in lines:
                        if self.done.is_set():
                            return
                        match = URL.search(line)
                        if match and not self.origin:
                            self.origin = match.group()
                            self.message = "Checking the public player page. This can take up to two minutes."
                            threading.Thread(target=self.check,args=(self.origin,),daemon=True).start()
            finally:
                watchdog.cancel()
            self.fail("Mobile link disconnected. Check the laptop’s internet and retry.")
        except RuntimeError as exc:
            self.fail(str(exc))
        except OSError:
            self.fail("Could not start the mobile link. Check internet access and retry.")

    def expire(self):
        if self.phase == "connecting":
            self.fail("The public link did not respond. Retry or use the Wi-Fi option.")
