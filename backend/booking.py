import hmac
import re
import sqlite3
from contextlib import closing
from datetime import date, datetime, time, timedelta, timezone
from pathlib import Path

from flask import Blueprint, current_app, request


SLUG = "centro-bienestar"
STEP = timedelta(minutes=15)
api = Blueprint("booking", __name__, url_prefix=f"/api/public/{SLUG}")

# Initial center policy adapted from the owner's template; administrators can edit it.
DEFAULT_TERMS = """Términos y condiciones de reserva — Centro Bienestar

1. Agendamiento
Tu hora quedará reservada una vez completado el formulario y recibida la confirmación de la cita. El valor corresponde al servicio seleccionado y se informa antes de confirmar. El pago de la consulta se gestiona directamente con el centro al momento de la atención.

2. Cambios, cancelaciones y puntualidad
Si necesitas solicitar un cambio o cancelar tu hora, avísanos con al menos 24 horas de anticipación a través de contacto@bienestar.example.test. Toda solicitud debe ser coordinada con el equipo del centro y está sujeta a disponibilidad. Te pedimos llegar puntualmente para aprovechar el tiempo de tu atención.

3. Protección de datos personales
Centro Bienestar es responsable de los datos personales solicitados al reservar. Tu nombre, RUT, correo electrónico y teléfono se utilizan para gestionar tu cita, evitar reservas superpuestas y contactarte en relación con tu atención. No incluyas antecedentes de salud en el formulario de reserva.

Para consultas sobre el uso de tus datos o solicitudes de acceso, rectificación o eliminación, puedes escribir a contacto@bienestar.example.test.

Al confirmar tu reserva, declaras haber leído y aceptado estas condiciones."""


def upgrade_terms(db):
    columns = {row["name"] for row in db.execute("PRAGMA table_info(center_settings)")}
    if "terms_text" not in columns:
        db.execute("ALTER TABLE center_settings ADD COLUMN terms_text TEXT NOT NULL DEFAULT ''")
        db.execute("UPDATE center_settings SET terms_text = ? WHERE id = 1", (DEFAULT_TERMS,))
    if "terms_version" not in columns:
        db.execute("ALTER TABLE center_settings ADD COLUMN terms_version INTEGER NOT NULL DEFAULT 1")
    columns = {row["name"] for row in db.execute("PRAGMA table_info(appointments)")}
    for name, kind in (("terms_text", "TEXT"), ("terms_version", "INTEGER"), ("terms_accepted_at", "TEXT")):
        if name not in columns:
            db.execute(f"ALTER TABLE appointments ADD COLUMN {name} {kind}")

# Normalize legacy demo labels once, before administrators can customize the catalog.
LEGACY_DEMO_SERVICE_NAMES = {
    "General consultation": "Sesión Psicológica",
    "Consulta general": "Sesión Psicológica",
    "Physical therapy": "Sesión Nutricional",
    "Kinesiología": "Sesión Nutricional",
    "Nutrition consultation": "Sesión Kinesiológica",
    "Consulta nutricional": "Sesión Kinesiológica",
    "Follow-up": "Sesión Acupuntura",
    "Consulta de seguimiento": "Sesión Acupuntura",
    "Wellness assessment": "Sesión Biomagnetismo",
    "Evaluación de bienestar": "Sesión Biomagnetismo",
}


def upgrade_service_names(db):
    if db.execute("PRAGMA user_version").fetchone()[0] == 0:
        db.executemany("UPDATE services SET name = ? WHERE name = ?",
                       [(current, legacy) for legacy, current in LEGACY_DEMO_SERVICE_NAMES.items()])
        db.execute("PRAGMA user_version = 1")


def upgrade_appointments(db):
    columns = {row["name"] for row in db.execute("PRAGMA table_info(appointments)")}
    if "cancelled_at" not in columns:
        db.execute("ALTER TABLE appointments ADD COLUMN cancelled_at TEXT")
    if "patient_rut_digest" not in columns:
        db.execute("ALTER TABLE appointments ADD COLUMN patient_rut_digest BLOB")
    db.execute("""CREATE INDEX IF NOT EXISTS active_appointments_by_patient_start
                  ON appointments (patient_rut_digest, starts_at)
                  WHERE cancelled_at IS NULL AND patient_rut_digest IS NOT NULL""")


def connect(path):
    db = sqlite3.connect(path, timeout=5)
    db.row_factory = sqlite3.Row
    db.execute("PRAGMA foreign_keys = ON")
    return db


def initialize(path):
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    with closing(connect(path)) as db:
        db.executescript("""
            BEGIN IMMEDIATE;
            CREATE TABLE IF NOT EXISTS center_settings (
                id INTEGER PRIMARY KEY CHECK (id = 1), name TEXT NOT NULL,
                description TEXT NOT NULL CHECK (length(description) <= 400),
                opens_at TEXT NOT NULL, closes_at TEXT NOT NULL CHECK (closes_at > opens_at)
            );
            INSERT INTO center_settings (id, name, description, opens_at, closes_at) VALUES
                (1, 'Centro Bienestar', 'Reserva un servicio con nuestros profesionales de bienestar.', '09:00', '18:00')
                ON CONFLICT(id) DO NOTHING;
            CREATE TABLE IF NOT EXISTS professionals (
                id INTEGER PRIMARY KEY, name TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS services (
                id INTEGER PRIMARY KEY, name TEXT NOT NULL,
                price_clp INTEGER NOT NULL CHECK (price_clp >= 0),
                duration_minutes INTEGER NOT NULL CHECK (duration_minutes > 0),
                active INTEGER NOT NULL DEFAULT 1
            );
            CREATE TABLE IF NOT EXISTS appointments (
                id INTEGER PRIMARY KEY,
                professional_id INTEGER NOT NULL REFERENCES professionals(id),
                service_id INTEGER NOT NULL REFERENCES services(id),
                starts_at TEXT NOT NULL, ends_at TEXT NOT NULL CHECK (ends_at > starts_at),
                service_name TEXT NOT NULL, price_clp INTEGER NOT NULL,
                patient_name TEXT NOT NULL, patient_email TEXT NOT NULL, patient_phone TEXT NOT NULL,
                cancelled_at TEXT, patient_rut_digest BLOB
            );
            CREATE INDEX IF NOT EXISTS appointments_by_professional_start
                ON appointments (professional_id, starts_at);
            INSERT INTO professionals VALUES (1, 'Elena Vidal'), (2, 'Mateo Reyes'), (3, 'Inés Silva')
                ON CONFLICT(id) DO NOTHING;
            INSERT INTO services (id, name, price_clp, duration_minutes) VALUES
                (1, 'Sesión Psicológica', 25000, 30), (2, 'Sesión Nutricional', 35000, 45),
                (3, 'Sesión Kinesiológica', 30000, 60), (4, 'Sesión Acupuntura', 18000, 20),
                (5, 'Sesión Biomagnetismo', 40000, 75)
                ON CONFLICT(id) DO NOTHING;
        """)
        with db:
            upgrade_service_names(db)
            upgrade_appointments(db)
            upgrade_terms(db)


def database():
    return closing(connect(current_app.config["DATABASE"]))


@api.before_request
def require_booking_storage():
    if not current_app.config["BOOKING_READY"]:
        return {"error": "booking_unavailable"}, 503


def booking_window():
    def next_month(day):
        return (day.replace(day=28) + timedelta(days=4)).replace(day=1)

    first = next_month(current_app.config["TODAY"]())
    return first, next_month(first) - timedelta(days=1)


def bookable_day(day):
    first, last = booking_window()
    return first <= day <= last


def timestamp(value):
    return value.isoformat(timespec="minutes")


def center_settings(db):
    return dict(db.execute("""SELECT name, description, opens_at, closes_at, terms_text, terms_version
                              FROM center_settings WHERE id = 1""").fetchone())


def slot_bounds(db, day):
    settings = center_settings(db)
    return tuple(datetime.combine(day, time.fromisoformat(settings[field])) for field in ("opens_at", "closes_at"))


def selection(db, service_id, professional_id):
    service = db.execute("SELECT * FROM services WHERE id = ? AND active = 1", (service_id,)).fetchone()
    professional = db.execute("SELECT * FROM professionals WHERE id = ?", (professional_id,)).fetchone()
    return service, professional


def active_services(db):
    return [dict(row) for row in db.execute(
        "SELECT id, name, price_clp, duration_minutes FROM services WHERE active = 1 ORDER BY id"
    )]


def overlapping(db, professional_id, start, end, exclude_id=None):
    return db.execute(
        """SELECT starts_at, ends_at FROM appointments
           WHERE professional_id = ? AND cancelled_at IS NULL AND starts_at < ? AND ends_at > ?
             AND (? IS NULL OR id != ?)""",
        (professional_id, end, start, exclude_id, exclude_id),
    )


def patient_overlapping(db, digest, start, end, exclude_id=None):
    return db.execute(
        """SELECT starts_at, ends_at FROM appointments WHERE patient_rut_digest = ? AND cancelled_at IS NULL
           AND starts_at < ? AND ends_at > ? AND (? IS NULL OR id != ?)""",
        (digest, end, start, exclude_id, exclude_id),
    )


@api.get("")
def profile():
    first, last = booking_window()
    with database() as db:
        return {
            **center_settings(db),
            "services": active_services(db),
            "professionals": [dict(row) for row in db.execute("SELECT * FROM professionals ORDER BY id")],
            "first_date": first.isoformat(), "last_date": last.isoformat(),
        }


@api.get("/availability")
def availability():
    try:
        day = date.fromisoformat(request.args.get("date", ""))
    except ValueError:
        return {"error": "invalid_date"}, 400
    service_id = request.args.get("service_id", type=int)
    professional_id = request.args.get("professional_id", type=int)
    if not bookable_day(day):
        return {"error": "invalid_date"}, 400
    if not valid_id(service_id) or not valid_id(professional_id):
        return {"error": "invalid_selection"}, 400

    with database() as db:
        start, close = slot_bounds(db, day)
        service, professional = selection(db, service_id, professional_id)
        if not service or not professional:
            return {"error": "invalid_selection"}, 400
        minutes = service["duration_minutes"]
        if minutes > (close - start).total_seconds() // 60:
            return {"slots": []}
        duration = timedelta(minutes=minutes)
        busy = list(overlapping(db, professional_id, timestamp(start), timestamp(close)))

    slots = []
    while (end := start + duration) <= close:
        if not any(timestamp(start) < row["ends_at"] and timestamp(end) > row["starts_at"] for row in busy):
            slots.append(timestamp(start))
        start += STEP
    return {"slots": slots}


def valid_id(value):
    return type(value) is int and 0 < value <= 2**63 - 1


def contact_details(data):
    fields = {"patient_name": 120, "patient_email": 254, "patient_phone": 40}
    values = []
    for field, limit in fields.items():
        value = data.get(field)
        if not isinstance(value, str) or not (1 <= len(value.strip()) <= limit):
            return None
        values.append(value.strip())
    if not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", values[1]):
        return None
    return values


def normalize_rut(value):
    if not isinstance(value, str) or len(value) > 32:
        return None
    match = re.fullmatch(r"([0-9]{1,8}|[0-9]{1,3}\.[0-9]{3}|[0-9]{1,2}(?:\.[0-9]{3}){2})-?([0-9Kk])",
                         value.strip())
    if not match:
        return None
    number = match[1].replace(".", "").lstrip("0")
    if not number:
        return None
    total = sum(int(digit) * (2 + index % 6) for index, digit in enumerate(reversed(number)))
    check_digit = "0123456789K"[(-total) % 11]
    if check_digit == match[2].upper():
        return f"{number}-{check_digit}"


@api.post("/appointments")
def confirm_appointment():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return {"error": "invalid_booking"}, 400
    service_id, professional_id = data.get("service_id"), data.get("professional_id")
    expected_price = data.get("expected_price_clp")
    contact = contact_details(data)
    if not valid_id(service_id) or not valid_id(professional_id) or not contact:
        return {"error": "invalid_booking"}, 400
    if type(expected_price) is not int or not 0 <= expected_price <= 2**53 - 1:
        return {"error": "invalid_expected_price"}, 400
    raw_start = data.get("starts_at")
    try:
        start = datetime.fromisoformat(raw_start)
    except (TypeError, ValueError):
        return {"error": "invalid_slot"}, 400
    if start.tzinfo is not None or timestamp(start) != raw_start:
        return {"error": "invalid_slot"}, 400
    rut = normalize_rut(data.get("patient_rut"))
    if rut is None:
        return {"error": "invalid_rut"}, 400
    key = current_app.config.get("PATIENT_RUT_KEY")
    if not key:
        return {"error": "booking_unavailable"}, 503
    patient_rut_digest = hmac.digest(key.encode("utf-8"), rut.encode("ascii"), "sha256")

    try:
        with database() as db, db:
            # Serialize writers before checking overlaps; a waiting writer reads the winner's commit.
            db.execute("BEGIN IMMEDIATE")
            opening, closing_time = slot_bounds(db, start.date())
            if start < opening or (start - opening) % STEP:
                return {"error": "invalid_slot"}, 400
            service, professional = selection(db, service_id, professional_id)
            if not service or not professional:
                return {"error": "invalid_selection"}, 400
            if not bookable_day(start.date()) or start >= closing_time:
                return {"error": "invalid_slot"}, 400
            minutes = service["duration_minutes"]
            if minutes > (closing_time - start).total_seconds() // 60:
                return {"error": "invalid_slot"}, 400
            end = start + timedelta(minutes=minutes)
            starts_at, ends_at = timestamp(start), timestamp(end)
            if overlapping(db, professional_id, starts_at, ends_at).fetchone():
                return {"error": "slot_unavailable"}, 409
            patient_conflict = patient_overlapping(db, patient_rut_digest, starts_at, ends_at).fetchone()
            if patient_conflict:
                return {"error": "slot_unavailable", "reason": "patient_overlap"}, 409
            if service["price_clp"] != expected_price:
                return {"error": "price_changed", "price_clp": service["price_clp"]}, 409
            if data.get("terms_accepted") is not True:
                return {"error": "terms_acceptance_required"}, 400
            if not valid_id(data.get("terms_version")):
                return {"error": "invalid_terms_version"}, 400
            terms = center_settings(db)
            if data["terms_version"] != terms["terms_version"]:
                return {"error": "terms_changed", "terms_text": terms["terms_text"],
                        "terms_version": terms["terms_version"]}, 409
            accepted_at = datetime.now(timezone.utc).isoformat(timespec="microseconds")
            service_name = service["name"]
            appointment = db.execute(
                """INSERT INTO appointments (professional_id, service_id, starts_at, ends_at,
                       service_name, price_clp, patient_name, patient_email, patient_phone, patient_rut_digest,
                       terms_text, terms_version, terms_accepted_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                (professional_id, service_id, starts_at, ends_at, service_name, service["price_clp"],
                 *contact, patient_rut_digest, terms["terms_text"], terms["terms_version"], accepted_at),
            )
            confirmation = {
                "id": appointment.lastrowid, "starts_at": starts_at, "ends_at": ends_at,
                "service_name": service_name, "price_clp": service["price_clp"],
                "professional_name": professional["name"],
            }
    except sqlite3.OperationalError as error:
        if error.sqlite_errorcode != sqlite3.SQLITE_BUSY:
            raise
        return {"error": "booking_busy"}, 503, {"Retry-After": "1"}
    return confirmation, 201
