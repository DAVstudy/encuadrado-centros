import re
import sqlite3
from contextlib import closing
from datetime import date, datetime
from hashlib import sha256
from secrets import token_urlsafe
from time import time

from flask import Blueprint, current_app, request, session
from werkzeug.security import check_password_hash, generate_password_hash

from .booking import (STEP, active_services, bookable_day, booking_window, center_settings, connect,
                      database, overlapping, patient_overlapping, slot_bounds, timestamp, valid_id)

api = Blueprint("panel", __name__, url_prefix="/api")
DEMO_ACCOUNTS = (
    (1, "admin@demo.test", "admin"),
    (2, "miembro@demo.test", "member"),
    (3, "limitado@demo.test", "limited"),
)
ACCOUNT_QUERY = """SELECT a.professional_id, a.role, a.password_hash, p.name
                   FROM accounts a JOIN professionals p ON p.id = a.professional_id"""
DAILY_TIME = re.compile(r"(?:[01][0-9]|2[0-3]):[0-5][0-9]")
MAX_SAFE_INTEGER = 2**53 - 1  # Preserve exact values through JSON and the browser.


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
    return {"role": account["role"], "name": account["name"], "professional_id": account["professional_id"]}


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

    contact_columns = "" if account["role"] == "limited" else ", a.patient_email, a.patient_phone"
    query = f"""SELECT a.id, a.starts_at, a.service_name, a.patient_name{contact_columns},
                       a.cancelled_at, p.name AS professional_name
                FROM appointments a JOIN professionals p ON p.id = a.professional_id"""
    params = ()
    if account["role"] == "member":
        query += " WHERE a.professional_id = ?"
        params = (account["professional_id"],)
    with database() as db:
        rows = db.execute(query + " ORDER BY a.starts_at, a.id", params)
        return {"appointments": [dict(row) for row in rows]}


def valid_text(value):
    return isinstance(value, str) and not re.search(r"[\x00\ud800-\udfff]", value)


def can_access_center(account):
    return account["role"] == "admin" or (
        account["role"] == "limited" and request.method in ("GET", "HEAD")
    )


@api.post("/appointments/<int:appointment_id>/cancel")
def cancel_appointment(appointment_id):
    account = active_account()
    if account is None:
        return {"error": "authentication_required"}, 401
    if account["role"] == "limited":
        return {"error": "forbidden"}, 403
    if not request.is_json:
        return {"error": "json_required"}, 415
    if not valid_id(appointment_id):
        return {"error": "appointment_not_found"}, 404
    with database() as db, db:
        appointment = db.execute(
            "SELECT professional_id, cancelled_at FROM appointments WHERE id = ?", (appointment_id,)
        ).fetchone()
        if appointment is None:
            return {"error": "appointment_not_found"}, 404
        if account["role"] != "admin" and appointment["professional_id"] != account["professional_id"]:
            return {"error": "forbidden"}, 403
        if appointment["cancelled_at"] is not None:
            return {"error": "appointment_already_cancelled"}, 409
        cancelled_at = datetime.now().isoformat(timespec="seconds")
        updated = db.execute(
            "UPDATE appointments SET cancelled_at = ? WHERE id = ? AND cancelled_at IS NULL",
            (cancelled_at, appointment_id),
        )
        if not updated.rowcount:
            return {"error": "appointment_already_cancelled"}, 409
    return {"id": appointment_id, "cancelled_at": cancelled_at}


def appointment_to_move(db, account, appointment_id):
    if not valid_id(appointment_id):
        return None, ({"error": "appointment_not_found"}, 404)
    appointment = db.execute("SELECT * FROM appointments WHERE id = ?", (appointment_id,)).fetchone()
    if appointment is None:
        return None, ({"error": "appointment_not_found"}, 404)
    if account["role"] != "admin" and appointment["professional_id"] != account["professional_id"]:
        return None, ({"error": "forbidden"}, 403)
    if appointment["cancelled_at"] is not None:
        return None, ({"error": "appointment_already_cancelled"}, 409)
    return appointment, None


def original_duration(appointment):
    return datetime.fromisoformat(appointment["ends_at"]) - datetime.fromisoformat(appointment["starts_at"])


@api.get("/appointments/<int:appointment_id>/availability")
def reschedule_availability(appointment_id):
    account = active_account()
    if account is None:
        return {"error": "authentication_required"}, 401
    if account["role"] == "limited":
        return {"error": "forbidden"}, 403
    with database() as db:
        # One read snapshot keeps appointment, schedule and busy intervals coherent.
        db.execute("BEGIN")
        appointment, error = appointment_to_move(db, account, appointment_id)
        if error:
            return error
        first, last = booking_window()
        original_day = datetime.fromisoformat(appointment["starts_at"]).date()
        try:
            day = date.fromisoformat(request.args["date"]) if "date" in request.args else (
                original_day if first <= original_day <= last else first)
        except ValueError:
            return {"error": "invalid_date"}, 400
        if not bookable_day(day):
            return {"error": "invalid_date"}, 400
        start, close = slot_bounds(db, day)
        duration = original_duration(appointment)
        busy = list(overlapping(db, appointment["professional_id"], timestamp(start), timestamp(close), appointment_id))
        busy += list(patient_overlapping(db, appointment["patient_rut_digest"], timestamp(start), timestamp(close), appointment_id))
        slots = []
        while start + duration <= close:
            if (timestamp(start) != appointment["starts_at"]
                    and not any(timestamp(start) < row["ends_at"] and timestamp(start + duration) > row["starts_at"] for row in busy)):
                slots.append(timestamp(start))
            start += STEP
        return {"date": day.isoformat(), "first_date": first.isoformat(), "last_date": last.isoformat(),
                "duration_minutes": int(duration.total_seconds() // 60), "slots": slots}


@api.post("/appointments/<int:appointment_id>/reschedule")
def reschedule_appointment(appointment_id):
    account = active_account()
    if account is None:
        return {"error": "authentication_required"}, 401
    if account["role"] == "limited":
        return {"error": "forbidden"}, 403
    if not request.is_json:
        return {"error": "json_required"}, 415
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return {"error": "invalid_slot"}, 400
    try:
        with database() as db, db:
            db.execute("BEGIN IMMEDIATE")
            appointment, error = appointment_to_move(db, account, appointment_id)
            if error:
                return error
            raw_start = data.get("starts_at")
            try:
                start = datetime.fromisoformat(raw_start)
            except (TypeError, ValueError):
                return {"error": "invalid_slot"}, 400
            if start.tzinfo is not None or timestamp(start) != raw_start or not bookable_day(start.date()):
                return {"error": "invalid_slot"}, 400
            opening, close = slot_bounds(db, start.date())
            end = start + original_duration(appointment)
            if start < opening or end > close or (start - opening) % STEP:
                return {"error": "invalid_slot"}, 400
            starts_at, ends_at = timestamp(start), timestamp(end)
            if (overlapping(db, appointment["professional_id"], starts_at, ends_at, appointment_id).fetchone()
                    or patient_overlapping(db, appointment["patient_rut_digest"], starts_at, ends_at, appointment_id).fetchone()):
                return {"error": "slot_unavailable"}, 409
            db.execute("UPDATE appointments SET starts_at = ?, ends_at = ? WHERE id = ?",
                       (starts_at, ends_at, appointment_id))
        return {"id": appointment_id, "starts_at": starts_at, "ends_at": ends_at}
    except sqlite3.OperationalError as error:
        if error.sqlite_errorcode != sqlite3.SQLITE_BUSY:
            raise
        return {"error": "reschedule_busy"}, 503, {"Retry-After": "1"}


@api.route("/center-settings", methods=["GET", "PUT"])
def edit_center():
    account = active_account()
    if account is None:
        return {"error": "authentication_required"}, 401
    if not can_access_center(account):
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
    terms = data.get("terms_text")
    if "terms_text" in data and (not valid_text(terms) or not terms.strip() or len(terms) > 10000):
        return {"error": "invalid_terms"}, 400
    opens_at, closes_at = data.get("opens_at"), data.get("closes_at")
    if not all(isinstance(value, str) and DAILY_TIME.fullmatch(value) for value in (opens_at, closes_at)) or opens_at >= closes_at:
        return {"error": "invalid_schedule"}, 400

    with database() as db, db:
        db.execute("BEGIN IMMEDIATE")
        db.execute("""UPDATE center_settings SET name = ?, description = ?, opens_at = ?, closes_at = ?
                      WHERE id = 1""", (name.strip(), description, opens_at, closes_at))
        if "terms_text" in data:
            db.execute("""UPDATE center_settings SET terms_text = ?, terms_version = terms_version + 1
                          WHERE id = 1 AND terms_text != ?""", (terms, terms))
        return center_settings(db)


@api.route("/services", methods=["GET", "POST"])
@api.route("/services/<int:service_id>", methods=["PUT", "DELETE"])
def catalog(service_id=None):
    account = active_account()
    if account is None:
        return {"error": "authentication_required"}, 401
    if not can_access_center(account):
        return {"error": "forbidden"}, 403
    if request.method in ("GET", "HEAD"):
        with database() as db:
            return {"services": active_services(db)}
    if not request.is_json:
        return {"error": "json_required"}, 415
    if service_id is not None and not valid_id(service_id):
        return {"error": "service_not_found"}, 404
    if request.method == "DELETE":
        with database() as db, db:
            retired = db.execute("UPDATE services SET active = 0 WHERE id = ? AND active = 1", (service_id,))
            return ("", 204) if retired.rowcount else ({"error": "service_not_found"}, 404)

    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return {"error": "invalid_service"}, 400
    name, price, minutes = data.get("name"), data.get("price_clp"), data.get("duration_minutes")
    if not valid_text(name) or not name.strip():
        return {"error": "invalid_name"}, 400
    if type(price) is not int or not 0 <= price <= MAX_SAFE_INTEGER:
        return {"error": "invalid_price"}, 400
    if type(minutes) is not int or not 1 <= minutes <= MAX_SAFE_INTEGER:
        return {"error": "invalid_duration"}, 400

    values = (name.strip(), price, minutes)
    with database() as db, db:
        if service_id is None:
            created = db.execute("INSERT INTO services (name, price_clp, duration_minutes) VALUES (?, ?, ?)", values)
            return dict(zip(("name", "price_clp", "duration_minutes"), values), id=created.lastrowid), 201
        updated = db.execute("""UPDATE services SET name = ?, price_clp = ?, duration_minutes = ?
                                WHERE id = ? AND active = 1""", (*values, service_id))
        if not updated.rowcount:
            return {"error": "service_not_found"}, 404
        return dict(zip(("name", "price_clp", "duration_minutes"), values), id=service_id)
