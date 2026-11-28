import re
from contextlib import closing
from hashlib import sha256
from secrets import token_urlsafe
from time import time

from flask import Blueprint, current_app, request, session
from werkzeug.security import check_password_hash, generate_password_hash

from .booking import center_settings, connect, database

api = Blueprint("panel", __name__, url_prefix="/api")
DEMO_ACCOUNTS = (
    (1, "admin@demo.test", "admin"),
    (2, "miembro@demo.test", "member"),
    (3, "limitado@demo.test", "limited"),
)
ACCOUNT_QUERY = """SELECT a.professional_id, a.role, a.password_hash, p.name
                   FROM accounts a JOIN professionals p ON p.id = a.professional_id"""
DAILY_TIME = re.compile(r"(?:[01][0-9]|2[0-3]):[0-5][0-9]")


def initialize(path, demo_password):
    with closing(connect(path)) as db, db:
        db.execute("""CREATE TABLE IF NOT EXISTS accounts (
            professional_id INTEGER PRIMARY KEY REFERENCES professionals(id),
            email TEXT NOT NULL UNIQUE COLLATE NOCASE,
            password_hash TEXT NOT NULL,
            role TEXT NOT NULL CHECK (role IN ('admin', 'member', 'limited'))
        )""")
        db.execute("""CREATE TABLE IF NOT EXISTS panel_sessions (
            token_hash TEXT PRIMARY KEY NOT NULL,
            professional_id INTEGER NOT NULL REFERENCES accounts(professional_id) ON DELETE CASCADE,
            expires_at INTEGER NOT NULL
        )""")
        if not demo_password:
            return
        existing = {row[0] for row in db.execute("SELECT professional_id FROM accounts")}
        db.executemany(
            """INSERT INTO accounts VALUES (?, ?, ?, ?)
               ON CONFLICT(professional_id) DO NOTHING""",
            [(id_, email, generate_password_hash(demo_password), role)
             for id_, email, role in DEMO_ACCOUNTS if id_ not in existing],
        )


@api.after_request
def prevent_private_caching(response):
    response.cache_control.no_store = True
    return response


def token_hash(token):
    return sha256(token.encode()).hexdigest()


def active_account():
    token = session.get("panel_token")
    if token is None or not current_app.config["PANEL_READY"]:
        return None
    with database() as db:
        return db.execute(
            ACCOUNT_QUERY + """ JOIN panel_sessions s ON s.professional_id = a.professional_id
                               WHERE s.token_hash = ? AND s.expires_at > ?""",
            (token_hash(token), int(time())),
        ).fetchone()


def revoke_current_session(db):
    token = session.get("panel_token")
    if token is not None:
        db.execute("DELETE FROM panel_sessions WHERE token_hash = ?", (token_hash(token),))


def identity(account):
    return {"role": account["role"], "name": account["name"]}


@api.post("/session")
def log_in():
    if not current_app.secret_key or not current_app.config["PANEL_READY"]:
        return {"error": "login_unavailable"}, 503
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return {"error": "invalid_credentials"}, 401
    email, password = data.get("email"), data.get("password")
    if not isinstance(email, str) or not isinstance(password, str) or len(email) > 254 or len(password) > 256:
        return {"error": "invalid_credentials"}, 401
    with database() as db:
        account = db.execute(ACCOUNT_QUERY + " WHERE a.email = ?", (email.strip(),)).fetchone()
    if account is None or not check_password_hash(account["password_hash"], password):
        return {"error": "invalid_credentials"}, 401

    token = token_urlsafe(32)
    now = int(time())
    expires = now + int(current_app.permanent_session_lifetime.total_seconds())
    with database() as db, db:
        revoke_current_session(db)
        db.execute("DELETE FROM panel_sessions WHERE expires_at <= ?", (now,))
        db.execute("INSERT INTO panel_sessions VALUES (?, ?, ?)",
                   (token_hash(token), account["professional_id"], expires))
    session.clear()
    session["panel_token"] = token
    return identity(account)


@api.get("/session")
def session_status():
    account = active_account()
    if account is None:
        return {"error": "authentication_required"}, 401
    return identity(account)


@api.post("/session/logout")
def log_out():
    # Require JSON on cookie-changing requests; cross-origin forms cannot send it.
    if not request.is_json:
        return {"error": "json_required"}, 415
    if session.get("panel_token") is not None:
        if not current_app.config["PANEL_READY"]:
            return {"error": "logout_unavailable"}, 503
        with database() as db, db:
            revoke_current_session(db)
    if current_app.secret_key:
        session.clear()
    return "", 204


@api.get("/agenda")
def agenda():
    account = active_account()
    if account is None:
        return {"error": "authentication_required"}, 401

    query = """SELECT a.id, a.starts_at, a.service_name, a.patient_name,
                      a.patient_email, a.patient_phone, p.name AS professional_name
               FROM appointments a JOIN professionals p ON p.id = a.professional_id"""
    params = ()
    if account["role"] != "admin":
        query += " WHERE a.professional_id = ?"
        params = (account["professional_id"],)
    with database() as db:
        rows = db.execute(query + " ORDER BY a.starts_at, a.id", params)
        return {"appointments": [dict(row) for row in rows]}


def valid_text(value):
    return isinstance(value, str) and not re.search(r"[\x00\ud800-\udfff]", value)


@api.route("/center-settings", methods=["GET", "PUT"])
def edit_center():
    account = active_account()
    if account is None:
        return {"error": "authentication_required"}, 401
    if account["role"] != "admin":
        return {"error": "forbidden"}, 403
    if request.method != "PUT":
        with database() as db:
            return center_settings(db)

    if not request.is_json:
        return {"error": "json_required"}, 415
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return {"error": "invalid_center_settings"}, 400
    name, description = data.get("name"), data.get("description")
    if not valid_text(name) or not name.strip():
        return {"error": "invalid_name"}, 400
    if not valid_text(description) or len(description) > 400:
        return {"error": "invalid_description"}, 400
    opens_at, closes_at = data.get("opens_at"), data.get("closes_at")
    if not all(isinstance(value, str) and DAILY_TIME.fullmatch(value) for value in (opens_at, closes_at)) or opens_at >= closes_at:
        return {"error": "invalid_schedule"}, 400

    with database() as db, db:
        db.execute("""UPDATE center_settings SET name = ?, description = ?, opens_at = ?, closes_at = ?
                      WHERE id = 1""", (name.strip(), description, opens_at, closes_at))
        return center_settings(db)
