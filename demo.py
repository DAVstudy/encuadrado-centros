"""Build and run an isolated local demo after installing the project dependencies."""

import argparse
import json
import os
from pathlib import Path
import secrets
import shutil
import subprocess
import sys


ROOT = Path(__file__).resolve().parent


def demo_settings(storage):
    path = storage / "config.json"
    if not path.exists():
        if (storage / "booking.sqlite3").exists():
            raise ValueError("Restore instance/demo/config.json before using the existing demo database; keys will not be regenerated.")
        storage.mkdir(parents=True, exist_ok=True, mode=0o700)
        settings = {
            "secret_key": secrets.token_hex(32),
            "patient_rut_key": secrets.token_hex(32),
            "password": secrets.token_urlsafe(12),
        }
        descriptor = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        with os.fdopen(descriptor, "w", encoding="utf-8") as file:
            json.dump(settings, file)
    try:
        settings = json.loads(path.read_text(encoding="utf-8"))
    except (ValueError, UnicodeError) as error:
        raise ValueError("Cannot read instance/demo/config.json; restore it without changing the demo keys.") from error
    if not isinstance(settings, dict) or not all(
        isinstance(settings.get(key), str) and len(settings[key]) >= 16
        for key in ("secret_key", "patient_rut_key", "password")
    ):
        raise ValueError("Invalid instance/demo/config.json; restore it without changing the demo keys.")
    return settings


def main(argv=None):
    parser = argparse.ArgumentParser(description="Build and start the local demo. Install Python and frontend dependencies first.")
    parser.add_argument("--port", type=int, default=5000, help="local HTTP port (default: 5000)")
    args = parser.parse_args(argv)
    if not 1 <= args.port <= 65535:
        parser.error("--port must be between 1 and 65535")
    try:
        from backend import create_app
    except ModuleNotFoundError:
        print("Install the Python dependencies first: python -m pip install -r requirements.txt", file=sys.stderr)
        return 1

    try:
        npm = shutil.which("npm")
        if npm is None:
            raise ValueError("npm is required. Install Node.js 24 and run npm --prefix frontend ci first.")
        subprocess.run([npm, "--prefix", str(ROOT / "frontend"), "run", "build"], check=True, cwd=ROOT)
        if not (ROOT / "frontend" / "dist" / "index.html").is_file():
            raise ValueError("npm did not produce frontend/dist/index.html; the demo was not started.")
        storage = ROOT / "instance" / "demo"
        settings = demo_settings(storage)
        os.environ["ENCUADRADO_DEMO_PASSWORD"] = settings["password"]
        app = create_app({
            "DATABASE": storage / "booking.sqlite3",
            "SECRET_KEY": settings["secret_key"],
            "PATIENT_RUT_KEY": settings["patient_rut_key"],
            "SESSION_COOKIE_SECURE": False,
            "FRONTEND_DIST": ROOT / "frontend" / "dist",
        })
        if not app.config["BOOKING_READY"] or not app.config["PANEL_READY"]:
            raise ValueError("Cannot initialize the local demo database. Existing data and keys were not reset.")
    except (OSError, ValueError, subprocess.CalledProcessError) as error:
        print(f"Demo startup failed: {error}", file=sys.stderr)
        return 1

    print(f"\nLocal demo: http://127.0.0.1:{args.port}", flush=True)
    print("Accounts: admin@demo.test | miembro@demo.test | limitado@demo.test")
    print(f"Shared demo password: {settings['password']}")
    print("Data and credentials persist in instance/demo/ (excluded from Git).")
    print("Local evaluation only; not a production server. Stop with Ctrl+C.\n", flush=True)
    app.run(host="127.0.0.1", port=args.port, debug=False, use_reloader=False)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
