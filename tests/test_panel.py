from contextlib import closing
from datetime import date

import pytest
from flask import Flask
from werkzeug.security import check_password_hash

from backend import booking, create_app


DEMO_PASSWORD = "fixture-only-password"
ACCOUNTS = [
    ("admin@demo.test", "admin", 1, "Elena Vidal"),
    ("miembro@demo.test", "member", 2, "Mateo Reyes"),
    ("limitado@demo.test", "limited", 3, "Inés Silva"),
]


@pytest.fixture
def config(tmp_path, monkeypatch):
    monkeypatch.setenv("ENCUADRADO_SECRET_KEY", "fixture-only-session-key")
    monkeypatch.setenv("ENCUADRADO_PATIENT_RUT_KEY", "fixture-only-patient-key")
    monkeypatch.setenv("ENCUADRADO_DEMO_PASSWORD", DEMO_PASSWORD)
    return {"TESTING": True, "DATABASE": tmp_path / "booking.sqlite3", "TODAY": lambda: date(2026, 5, 5)}


def login(client, email, password=DEMO_PASSWORD):
    return client.post("/api/session", json={"email": email, "password": password})


CATALOG = "/api/services"
PUBLIC = f"/api/public/{booking.SLUG}"
SERVICE = {"name": "Consulta general", "price_clp": 0, "duration_minutes": 45}


@pytest.mark.parametrize("email,read_status,write_status", [
    (None, 401, 401), ("miembro@demo.test", 403, 403), ("limitado@demo.test", 200, 403),
])
def test_catalog_read_and_write_permissions(config, email, read_status, write_status):
    client = create_app(config).test_client()
    if email:
        assert login(client, email).status_code == 200
    before = client.get(PUBLIC).json["services"]
    snapshot = config["DATABASE"].read_bytes()
    response = client.get(CATALOG)
    assert response.status_code == read_status
    assert client.head(CATALOG).status_code == read_status
    if read_status == 200:
        assert response.json == {"services": before}
        assert response.cache_control.no_store
    assert client.post(CATALOG, json=SERVICE).status_code == write_status
    assert client.put(f"{CATALOG}/1", json=SERVICE).status_code == write_status
    assert client.delete(f"{CATALOG}/1", json={}).status_code == write_status
    assert client.get(PUBLIC).json["services"] == before
    assert config["DATABASE"].read_bytes() == snapshot


def test_catalog_validation(config):
    client = create_app(config).test_client()
    assert login(client, "admin@demo.test").status_code == 200
    before = client.get(PUBLIC).json["services"]
    for field, value in [("name", "  "), ("price_clp", -1), ("price_clp", 1.5),
                         ("price_clp", False), ("price_clp", 2**53), ("duration_minutes", 0),
                         ("duration_minutes", 1.5), ("duration_minutes", True)]:
        payload = {**SERVICE, field: value}
        assert client.post(CATALOG, json=payload).status_code == 400
        assert client.put(f"{CATALOG}/1", json=payload).status_code == 400
    assert client.delete(f"{CATALOG}/1").status_code == 415
    assert client.get(PUBLIC).json["services"] == before


def test_service_longer_than_daily_schedule_cannot_be_booked(config):
    client = create_app(config).test_client()
    assert login(client, "admin@demo.test").status_code == 200
    created = client.post(CATALOG, json={**SERVICE, "duration_minutes": 2**53 - 1})
    assert created.status_code == 201
    service_id = created.json["id"]
    assert client.get(f"{PUBLIC}/availability?service_id={service_id}&professional_id=1&date=2026-06-01").json == {"slots": []}
    response = client.post(f"{PUBLIC}/appointments", json={
        "service_id": service_id, "professional_id": 1, "starts_at": "2026-06-01T09:00", "expected_price_clp": 0,
        "patient_name": "Paciente", "patient_email": "paciente@example.test", "patient_phone": "555-0100",
        "patient_rut": "12.345.678-5",
    })
    assert (response.status_code, response.json) == (400, {"error": "invalid_slot"})


def test_catalog_lifecycle_preserves_confirmed_appointments(config):
    app = create_app(config)
    admin, public = app.test_client(), app.test_client()
    assert login(admin, "admin@demo.test").status_code == 200
    created = admin.post(CATALOG, json=SERVICE)
    assert created.status_code == 201
    service_id = created.json["id"]
    assert created.json == {"id": service_id, **SERVICE}
    assert created.json in public.get(PUBLIC).json["services"]
    assert created.json in admin.get(CATALOG).json["services"]

    payload = {"service_id": service_id, "professional_id": 1, "starts_at": "2026-06-01T09:00",
               "expected_price_clp": 0,
               "patient_name": "Paciente", "patient_email": "paciente@example.test", "patient_phone": "555-0100",
               "patient_rut": "12.345.678-5", "terms_accepted": True, "terms_version": 1}
    confirmation = public.post(f"{PUBLIC}/appointments", json=payload)
    snapshot = ("2026-06-01T09:00", "2026-06-01T09:45", SERVICE["name"], 0)
    assert confirmation.status_code == 201
    assert tuple(confirmation.json[key] for key in ("starts_at", "ends_at", "service_name", "price_clp")) == snapshot

    path = f"{CATALOG}/{service_id}"
    updated = {"name": "Kinesiología", "price_clp": 25000, "duration_minutes": 90}
    assert admin.put(path, json=updated).json == {"id": service_id, **updated}
    assert {"id": service_id, **updated} in create_app(config).test_client().get(PUBLIC).json["services"]
    availability = f"{PUBLIC}/availability?service_id={service_id}&professional_id=1&date=2026-06-01"
    assert public.get(availability).json["slots"][-1] == "2026-06-01T16:30"
    payload["starts_at"] = "2026-06-01T16:30"
    payload["expected_price_clp"] = updated["price_clp"]
    new_booking = public.post(f"{PUBLIC}/appointments", json=payload)
    assert new_booking.status_code == 201
    assert new_booking.json["ends_at"] == "2026-06-01T18:00"
    assert new_booking.json["service_name"] == updated["name"]
    assert new_booking.json["price_clp"] == updated["price_clp"]

    assert admin.delete(path, json={}).status_code == 204
    assert admin.put(path, json=SERVICE).status_code == 404
    restarted = create_app(config).test_client()
    assert service_id not in {service["id"] for service in restarted.get(PUBLIC).json["services"]}
    assert restarted.get(availability).json == {"error": "invalid_selection"}
    payload["starts_at"] = "2026-06-01T12:00"
    assert restarted.post(f"{PUBLIC}/appointments", json=payload).json == {"error": "invalid_selection"}
    with closing(booking.connect(config["DATABASE"])) as db:
        rows = db.execute("SELECT starts_at, ends_at, service_name, price_clp FROM appointments ORDER BY id").fetchall()
        assert [tuple(row) for row in rows] == [snapshot, ("2026-06-01T16:30", "2026-06-01T18:00", "Kinesiología", 25000)]
    assert {row["service_name"] for row in admin.get("/api/agenda").json["appointments"]} == {"Consulta general", "Kinesiología"}


@pytest.mark.parametrize("email,role,name", [(email, role, name) for email, role, _, name in ACCOUNTS])
def test_login_and_logout(config, email, role, name):
    client = create_app(config).test_client()
    for endpoint in ("/api/session", "/api/agenda"):
        assert client.get(endpoint).status_code == 401
    assert login(client, email, "incorrecta").status_code == 401
    assert login(client, "nadie@demo.test").status_code == 401
    response = login(client, email.upper())
    assert response.status_code == 200
    assert response.json == {"role": role, "name": name, "professional_id": next(
        professional_id for _, account_role, professional_id, _ in ACCOUNTS if account_role == role)}
    assert "HttpOnly" in response.headers["Set-Cookie"]
    assert "SameSite=Strict" in response.headers["Set-Cookie"]
    assert client.get("/api/session").json == response.json
    assert client.get("/api/agenda").status_code == 200
    assert client.post("/api/session/logout").status_code == 415
    assert client.post("/api/session/logout", json={}).status_code == 204
    for endpoint in ("/api/session", "/api/agenda"):
        assert client.get(endpoint).status_code == 401


def test_identity_uses_authenticated_professional_fk(config):
    from werkzeug.security import generate_password_hash

    app = create_app(config)
    with closing(booking.connect(config["DATABASE"])) as db, db:
        db.execute("INSERT INTO professionals VALUES (?, ?)", (42, "Elena Vidal"))
        db.execute("INSERT INTO accounts VALUES (?, ?, ?, ?)",
                   (42, "other@demo.test", generate_password_hash(DEMO_PASSWORD), "member"))
    client = app.test_client()
    response = login(client, "other@demo.test")
    expected = {"role": "member", "name": "Elena Vidal", "professional_id": 42}
    assert response.status_code == 200
    assert response.json == expected
    assert client.get("/api/session").json == expected


def reserve(client, professional_id, minute):
    payload = {
        "professional_id": professional_id, "service_id": 1, "expected_price_clp": 25000,
        "starts_at": f"2026-06-01T{minute}", "patient_name": f"Paciente {professional_id}",
        "patient_email": f"paciente{professional_id}@example.test", "patient_phone": "555-0100",
        "patient_rut": {1: "1-9", 2: "2-7", 3: "3-5"}[professional_id],
        "terms_accepted": True, "terms_version": 1,
    }
    response = client.post(f"/api/public/{booking.SLUG}/appointments", json=payload)
    assert response.status_code == 201
    return {
        **{key: response.json[key] for key in ("id", "starts_at", "professional_name", "service_name")},
        **{key: payload[key] for key in ("patient_name", "patient_email", "patient_phone")},
        "cancelled_at": None,
    }


def test_h1_reservations_and_account_isolation(config):
    # Start with an H1 database and a reservation made before any demo accounts exist.
    booking.initialize(config["DATABASE"])
    previous = Flask(__name__)
    previous.config.update(config, BOOKING_READY=True, PATIENT_RUT_KEY="fixture-only-patient-key")
    previous.register_blueprint(booking.api)
    existing = reserve(previous.test_client(), 2, "09:00")
    app = create_app(config)
    anonymous = app.test_client()
    admin_appointment = reserve(anonymous, 1, "09:15")
    limited_appointment = reserve(anonymous, 3, "09:30")
    assert anonymous.get("/api/agenda").json == {"error": "authentication_required"}

    center_appointments = [existing, admin_appointment, limited_appointment]
    limited_rows = [{key: value for key, value in row.items() if key not in ("patient_email", "patient_phone")}
                    for row in center_appointments]
    for (email, _, professional_id, _), expected in zip(
        ACCOUNTS, [center_appointments, [existing], limited_rows],
        strict=True,
    ):
        client = app.test_client()
        assert login(client, email).status_code == 200
        other_id = professional_id % 3 + 1
        agenda = client.get(f"/api/agenda?professional_id={other_id}&role=admin")
        assert agenda.status_code == 200
        assert agenda.json == {"appointments": expected}
        assert agenda.cache_control.no_store

    with closing(booking.connect(config["DATABASE"])) as db:
        rows = db.execute("SELECT professional_id, password_hash FROM accounts ORDER BY professional_id").fetchall()
        assert [row["professional_id"] for row in rows] == [1, 2, 3]
        assert all(row["password_hash"] != DEMO_PASSWORD and check_password_hash(row["password_hash"], DEMO_PASSWORD)
                   for row in rows)


def test_login_without_secret_is_unavailable(config, monkeypatch):
    monkeypatch.delenv("ENCUADRADO_SECRET_KEY")
    client = create_app(config).test_client()
    assert login(client, ACCOUNTS[0][0]).status_code == 503
    assert client.get("/api/agenda").status_code == 401
    assert client.get(f"/api/public/{booking.SLUG}").status_code == 200


def test_logout_revokes_only_the_current_server_session(config):
    app = create_app(config)
    current = app.test_client()
    same_session = app.test_client()
    other_session = app.test_client()
    for client in (current, other_session):
        assert login(client, ACCOUNTS[0][0]).status_code == 200

    cookie_name = app.config["SESSION_COOKIE_NAME"]
    original_cookie = current.get_cookie(cookie_name)
    assert original_cookie is not None
    # Keep the same session in a separate cookie jar so logout cannot clear it there.
    same_session.set_cookie(cookie_name, original_cookie.value)
    assert same_session.get("/api/agenda").status_code == 200

    assert current.post("/api/session/logout", json={}).status_code == 204
    assert current.get_cookie(cookie_name) is None
    response = same_session.get("/api/agenda")
    assert (response.status_code, response.json) == (401, {"error": "authentication_required"})
    assert other_session.get("/api/agenda").status_code == 200


@pytest.mark.parametrize("payload", [[], {"email": 0, "password": False},
    {"email": "x" * 255, "password": DEMO_PASSWORD},
    {"email": "miembro@demo.test", "password": "x" * 257},
])
def test_rejected_login_leaves_database_unchanged(config, payload):
    client = create_app(config).test_client()
    before = config["DATABASE"].read_bytes()
    response = client.post("/api/session", json=payload)
    assert (response.status_code, response.json) == (401, {"error": "invalid_credentials"})
    response = client.get("/api/agenda")
    assert (response.status_code, response.json) == (401, {"error": "authentication_required"})
    assert response.cache_control.no_store
    assert config["DATABASE"].read_bytes() == before


def test_limited_empty_agenda_rejects_writes(config):
    client = create_app(config).test_client()
    assert login(client, "limitado@demo.test").status_code == 200
    assert client.get("/api/agenda").json == {"appointments": []}
    before = config["DATABASE"].read_bytes()
    for method in ("POST", "PUT", "PATCH", "DELETE"):
        assert client.open("/api/agenda", method=method, json={}).status_code == 405
        assert config["DATABASE"].read_bytes() == before


def test_limited_write_denials_precede_payload_validation_and_preserve_database(config):
    app = create_app(config)
    appointment = reserve(app.test_client(), 1, "09:00")
    limited = app.test_client()
    assert login(limited, "limitado@demo.test").status_code == 200
    before = config["DATABASE"].read_bytes()
    for method, path in [
        ("PUT", "/api/center-settings"), ("POST", CATALOG),
        ("PUT", f"{CATALOG}/1"), ("DELETE", f"{CATALOG}/1"),
        ("POST", f"/api/appointments/{appointment['id']}/cancel"),
    ]:
        for body in ({"json": []}, {"data": "plain", "content_type": "text/plain"}):
            response = limited.open(path, method=method, **body)
            assert (response.status_code, response.json) == (403, {"error": "forbidden"})
            assert response.cache_control.no_store
            assert config["DATABASE"].read_bytes() == before


def cancel(client, appointment_id, **kwargs):
    return client.post(f"/api/appointments/{appointment_id}/cancel", **kwargs)


def stored_cancellations(database):
    with closing(booking.connect(database)) as db:
        return {row["id"]: row["cancelled_at"] for row in db.execute("SELECT id, cancelled_at FROM appointments")}


def test_cancellation_permissions_leave_rejected_appointments_unchanged(config):
    app = create_app(config)
    public = app.test_client()
    member_appointment = reserve(public, 2, "09:00")
    admin_appointment = reserve(public, 1, "09:15")
    limited_appointment = reserve(public, 3, "09:30")
    baseline = stored_cancellations(config["DATABASE"])

    anonymous = app.test_client()
    assert cancel(anonymous, member_appointment["id"], json={}).status_code == 401
    limited = app.test_client()
    assert login(limited, "limitado@demo.test").status_code == 200
    for appointment in (member_appointment, admin_appointment, limited_appointment):
        assert cancel(limited, appointment["id"], json={}).status_code == 403

    member = app.test_client()
    assert login(member, "miembro@demo.test").status_code == 200
    for appointment in (admin_appointment, limited_appointment):
        assert cancel(member, appointment["id"], json={}).status_code == 403
    assert stored_cancellations(config["DATABASE"]) == baseline

    cancelled = cancel(member, member_appointment["id"], json={})
    assert cancelled.status_code == 200
    assert cancelled.json["id"] == member_appointment["id"]
    assert cancelled.json["cancelled_at"]
    assert stored_cancellations(config["DATABASE"]) == {
        **baseline, member_appointment["id"]: cancelled.json["cancelled_at"],
    }

    admin = app.test_client()
    assert login(admin, "admin@demo.test").status_code == 200
    for appointment in (admin_appointment, limited_appointment):
        assert cancel(admin, appointment["id"], json={}).status_code == 200
    assert all(stored_cancellations(config["DATABASE"]).values())


def test_cancelled_appointment_stays_in_history_with_original_data(config):
    app = create_app(config)
    admin = app.test_client()
    assert login(admin, "admin@demo.test").status_code == 200
    appointment = reserve(app.test_client(), 1, "09:00")
    before = admin.get("/api/agenda").json["appointments"]
    assert [row["id"] for row in before] == [appointment["id"]]

    cancelled = cancel(admin, appointment["id"], json={})
    assert cancelled.status_code == 200

    after = admin.get("/api/agenda").json["appointments"]
    assert len(after) == 1
    assert {key: after[0][key] for key in after[0] if key != "cancelled_at"} == {
        key: before[0][key] for key in before[0] if key != "cancelled_at"}
    assert after[0]["cancelled_at"] == cancelled.json["cancelled_at"]

    with closing(booking.connect(config["DATABASE"])) as db:
        rows = db.execute(
            """SELECT professional_id, service_id, starts_at, ends_at, service_name, price_clp,
                      patient_name, patient_email, patient_phone FROM appointments"""
        ).fetchall()
    assert [tuple(row) for row in rows] == [(
        1, 1, "2026-06-01T09:00", "2026-06-01T09:30", "Sesión Psicológica", 25000,
        "Paciente 1", "paciente1@example.test", "555-0100",
    )]


def test_cancelled_appointment_releases_the_slot_for_new_bookings(config):
    app = create_app(config)
    admin, public = app.test_client(), app.test_client()
    assert login(admin, "admin@demo.test").status_code == 200
    availability = f"/api/public/{booking.SLUG}/availability?service_id=1&professional_id=1&date=2026-06-01"
    assert "2026-06-01T09:00" in public.get(availability).json["slots"]
    appointment = reserve(public, 1, "09:00")
    assert "2026-06-01T09:00" not in public.get(availability).json["slots"]

    assert cancel(admin, appointment["id"], json={}).status_code == 200
    assert "2026-06-01T09:00" in public.get(availability).json["slots"]
    rebooked = public.post(f"/api/public/{booking.SLUG}/appointments", json={
        "service_id": 1, "professional_id": 1, "starts_at": "2026-06-01T09:00", "expected_price_clp": 25000,
        "patient_name": "Otro Paciente", "patient_email": "otro@example.test", "patient_phone": "555-0101",
        "patient_rut": "6-K",
        "terms_accepted": True, "terms_version": 1,
    })
    assert rebooked.status_code == 201

    # The released hour is still subject to the current schedule rules.
    settings = admin.get("/api/center-settings").json
    assert admin.put("/api/center-settings", json={**settings, "opens_at": "10:00"}).status_code == 200
    assert "2026-06-01T09:00" not in public.get(availability).json["slots"]


def test_repeated_cancellation_is_rejected_without_changing_the_row(config):
    app = create_app(config)
    admin = app.test_client()
    assert login(admin, "admin@demo.test").status_code == 200
    appointment = reserve(app.test_client(), 1, "09:00")
    assert cancel(admin, appointment["id"], json={}).status_code == 200
    first = stored_cancellations(config["DATABASE"])

    repeated = cancel(admin, appointment["id"], json={})
    assert (repeated.status_code, repeated.json) == (409, {"error": "appointment_already_cancelled"})
    assert stored_cancellations(config["DATABASE"]) == first


def test_cancellation_requires_json_and_a_known_appointment(config):
    app = create_app(config)
    admin = app.test_client()
    assert login(admin, "admin@demo.test").status_code == 200
    appointment = reserve(app.test_client(), 1, "09:00")

    assert cancel(admin, appointment["id"]).status_code == 415
    assert stored_cancellations(config["DATABASE"]) == {appointment["id"]: None}
    assert cancel(admin, 9999, json={}).status_code == 404
    assert cancel(admin, appointment["id"], json={}).status_code == 200


def test_legacy_appointments_gain_cancellation_without_data_loss(config):
    app = create_app(config)
    appointment = reserve(app.test_client(), 1, "09:00")
    columns = "id, professional_id, service_id, starts_at, ends_at, service_name, price_clp, patient_name, patient_email, patient_phone"
    with closing(booking.connect(config["DATABASE"])) as db, db:
        snapshot = [tuple(row) for row in db.execute(f"SELECT {columns} FROM appointments ORDER BY id")]
        db.execute("DROP INDEX active_appointments_by_patient_start")
        db.execute("ALTER TABLE appointments DROP COLUMN patient_rut_digest")
        db.execute("ALTER TABLE appointments DROP COLUMN cancelled_at")

    restarted = create_app(config)
    assert restarted.test_client().get("/api/agenda").status_code == 401
    with closing(booking.connect(config["DATABASE"])) as db:
        assert "cancelled_at" in {row["name"] for row in db.execute("PRAGMA table_info(appointments)")}
        assert tuple(db.execute("SELECT cancelled_at FROM appointments").fetchone()) == (None,)
        assert tuple(db.execute("SELECT patient_rut_digest FROM appointments").fetchone()) == (None,)
        assert [tuple(row) for row in db.execute(f"SELECT {columns} FROM appointments ORDER BY id")] == snapshot
    assert appointment["id"] in stored_cancellations(config["DATABASE"])
    legacy_slot = f"{PUBLIC}/availability?service_id=1&professional_id=1&date=2026-06-01"
    assert appointment["starts_at"] not in restarted.test_client().get(legacy_slot).json["slots"]
