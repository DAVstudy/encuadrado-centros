import os
import sqlite3
from datetime import date, timedelta
from pathlib import Path

from flask import Flask, send_from_directory

from . import booking, panel

FRONTEND_DIST = Path(__file__).resolve().parent.parent / "frontend" / "dist"


def create_app(config=None) -> Flask:
    app = Flask(__name__, static_folder=None)
    app.config.from_mapping(
        FRONTEND_DIST=FRONTEND_DIST,
        DATABASE=os.environ.get("ENCUADRADO_DATABASE") or Path(app.instance_path) / "booking.sqlite3",
        TODAY=date.today,
        SECRET_KEY=os.environ.get("ENCUADRADO_SECRET_KEY"),
        PATIENT_RUT_KEY=os.environ.get("ENCUADRADO_PATIENT_RUT_KEY"),
        SESSION_COOKIE_HTTPONLY=True,
        SESSION_COOKIE_SAMESITE="Strict",
        SESSION_COOKIE_SECURE=os.environ.get("ENCUADRADO_SECURE_COOKIE") == "1",
        PERMANENT_SESSION_LIFETIME=timedelta(hours=8),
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
    app.config["PANEL_READY"] = False
    if app.config["BOOKING_READY"]:
        try:
            panel.initialize(app.config["DATABASE"], os.environ.get("ENCUADRADO_DEMO_PASSWORD"))
        except sqlite3.Error:
            app.logger.exception("Could not initialize panel storage")
        else:
            app.config["PANEL_READY"] = True
    app.register_blueprint(panel.api)

    @app.get("/api/health")
    def health():
        return {"status": "ok"}

    @app.get("/")
    @app.get(f"/centros/{booking.SLUG}")
    @app.get("/iniciar-sesion")
    @app.get("/agenda")
    @app.get("/agendar")
    def index():
        return send_from_directory(app.config["FRONTEND_DIST"], "index.html")

    @app.get("/assets/<path:filename>")
    def asset(filename):
        return send_from_directory(app.config["FRONTEND_DIST"] / "assets", filename)

    return app
