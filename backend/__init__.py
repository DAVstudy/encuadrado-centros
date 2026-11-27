import os
import sqlite3
from datetime import date
from pathlib import Path

from flask import Flask, send_from_directory

from . import booking

FRONTEND_DIST = Path(__file__).resolve().parent.parent / "frontend" / "dist"


def create_app(config=None) -> Flask:
    app = Flask(__name__, static_folder=None)
    app.config.from_mapping(
        FRONTEND_DIST=FRONTEND_DIST,
        DATABASE=os.environ.get("ENCUADRADO_DATABASE") or Path(app.instance_path) / "booking.sqlite3",
        TODAY=date.today,
    )
    if config is not None:
        app.config.update(config)
    try:
        booking.initialize(app.config["DATABASE"])
    except (OSError, sqlite3.Error):
        app.logger.exception("Could not initialize booking storage")
        app.config["BOOKING_READY"] = False
    else:
        app.config["BOOKING_READY"] = True
    app.register_blueprint(booking.api)

    @app.get("/api/health")
    def health():
        return {"status": "ok"}

    @app.get("/")
    @app.get(f"/centros/{booking.SLUG}")
    def index():
        return send_from_directory(app.config["FRONTEND_DIST"], "index.html")

    @app.get("/assets/<path:filename>")
    def asset(filename):
        return send_from_directory(app.config["FRONTEND_DIST"] / "assets", filename)

    return app
