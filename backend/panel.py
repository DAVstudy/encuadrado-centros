from contextlib import closing

from flask import Blueprint, current_app, request, session
from werkzeug.security import check_password_hash, generate_password_hash

from .booking import connect, database

api = Blueprint("panel", __name__, url_prefix="/api")
DEMO_ACCOUNTS = (
    (1, "admin@demo.test", "admin"),
    (2, "miembro@demo.test", "member"),
    (3, "limitado@demo.test", "limited"),
)
ACCOUNT_QUERY = """SELECT a.professional_id, a.role, a.password_hash, p.name
                   FROM accounts a JOIN professionals p ON p.id = a.professional_id"""


def initialize(path, demo_password):
    with closing(connect(path)) as db, db:
        db.execute("""CREATE TABLE IF NOT EXISTS accounts (
            professional_id INTEGER PRIMARY KEY REFERENCES professionals(id),
            email TEXT NOT NULL UNIQUE COLLATE NOCASE,
            password_hash TEXT NOT NULL,
            role TEXT NOT NULL CHECK (role IN ('admin', 'member', 'limited'))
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


def active_account():
    professional_id = session.get("professional_id")
    if professional_id is None or not current_app.config["PANEL_READY"]:
        return None
    with database() as db:
        return db.execute(ACCOUNT_QUERY + " WHERE a.professional_id = ?", (professional_id,)).fetchone()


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

    session.clear()
    session["professional_id"] = account["professional_id"]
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
