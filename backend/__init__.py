from pathlib import Path

from flask import Flask, send_from_directory

FRONTEND_DIST = Path(__file__).resolve().parent.parent / "frontend" / "dist"


def create_app() -> Flask:
    app = Flask(__name__, static_folder=None)
    app.config["FRONTEND_DIST"] = FRONTEND_DIST

    @app.get("/api/health")
    def health():
        return {"status": "ok"}

    @app.get("/")
    def index():
        return send_from_directory(app.config["FRONTEND_DIST"], "index.html")

    @app.get("/assets/<path:filename>")
    def asset(filename):
        return send_from_directory(app.config["FRONTEND_DIST"] / "assets", filename)

    return app
