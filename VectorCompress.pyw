"""Optional local desktop shortcut for the Streamlit project."""
import os
from pathlib import Path
import subprocess
import sys
import time
from urllib.request import urlopen
import webbrowser

ROOT = Path(__file__).resolve().parent
URL = "http://127.0.0.1:8521"


def running():
    try:
        with urlopen(URL + "/_stcore/health", timeout=.6) as response:
            return response.read().strip() == b"ok"
    except OSError:
        return False


if __name__ == "__main__":
    if not running():
        runtimes = [ROOT / ".venv" / "Scripts" / "python.exe",
                    ROOT.parent.parent / "work" / "env" / "Scripts" / "python.exe"]
        python = next((str(path) for path in runtimes if path.exists()), sys.executable)
        process = subprocess.Popen([python, "-m", "streamlit", "run", "app.py",
                                    "--server.headless=true", "--server.port=8521",
                                    "--server.address=127.0.0.1"],
                                   cwd=ROOT, env=dict(os.environ, OPENBLAS_NUM_THREADS="2"),
                                   creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
        for _ in range(90):
            if running() or process.poll() is not None:
                break
            time.sleep(.5)
    if running():
        webbrowser.open(URL)
    else:
        from tkinter.messagebox import showerror
        showerror("VectorCompress", "The local server could not start. Check the Python dependencies and availability of port 8521.")
