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
    monkeypatch.setenv("ENCUADRADO_DEMO_PASSWORD", DEMO_PASSWORD)
    return {"TESTING": True, "DATABASE": tmp_path / "booking.sqlite3", "TODAY": lambda: date(2026, 5, 5)}


def login(client, email, password=DEMO_PASSWORD):
    return client.post("/api/session", json={"email": email, "password": password})


CATALOG = "/api/services"
PUBLIC = f"/api/public/{booking.SLUG}"
SERVICE = {"name": "Consulta general", "price_clp": 0, "duration_minutes": 45}


@pytest.mark.parametrize("email,status", [(None, 401), ("miembro@demo.test", 403), ("limitado@demo.test", 403)])
def test_catalog_is_admin_only(config, email, status):
    client = create_app(config).test_client()
    if email:
        assert login(client, email).status_code == 200
    before = client.get(PUBLIC).json["services"]
    assert client.get(CATALOG).status_code == status
    assert client.post(CATALOG, json=SERVICE).status_code == status
    assert client.put(f"{CATALOG}/1", json=SERVICE).status_code == status
    assert client.delete(f"{CATALOG}/1", json={}).status_code == status
    assert client.get(PUBLIC).json["services"] == before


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
        "service_id": service_id, "professional_id": 1, "starts_at": "2026-06-01T09:00",
        "patient_name": "Paciente", "patient_email": "paciente@example.test", "patient_phone": "555-0100",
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
               "patient_name": "Paciente", "patient_email": "paciente@example.test", "patient_phone": "555-0100"}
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
    assert response.json == {"role": role, "name": name}
    assert "HttpOnly" in response.headers["Set-Cookie"]
    assert "SameSite=Strict" in response.headers["Set-Cookie"]
    assert client.get("/api/session").json == response.json
    assert client.get("/api/agenda").status_code == 200
    assert client.post("/api/session/logout").status_code == 415
    assert client.post("/api/session/logout", json={}).status_code == 204
    for endpoint in ("/api/session", "/api/agenda"):
        assert client.get(endpoint).status_code == 401


def reserve(client, professional_id, minute):
    payload = {
        "professional_id": professional_id, "service_id": 1,
        "starts_at": f"2026-06-01T{minute}", "patient_name": f"Paciente {professional_id}",
        "patient_email": f"paciente{professional_id}@example.test", "patient_phone": "555-0100",
    }
    response = client.post(f"/api/public/{booking.SLUG}/appointments", json=payload)
    assert response.status_code == 201
    return {
        **{key: response.json[key] for key in ("id", "starts_at", "professional_name", "service_name")},
        **{key: payload[key] for key in ("patient_name", "patient_email", "patient_phone")},
    }


def test_h1_reservations_and_account_isolation(config):
    # Start with an H1 database and a reservation made before any demo accounts exist.
    booking.initialize(config["DATABASE"])
    previous = Flask(__name__)
    previous.config.update(config, BOOKING_READY=True)
    previous.register_blueprint(booking.api)
    existing = reserve(previous.test_client(), 2, "09:00")
    app = create_app(config)
    anonymous = app.test_client()
    admin_appointment = reserve(anonymous, 1, "09:15")
    limited_appointment = reserve(anonymous, 3, "09:30")
    assert anonymous.get("/api/agenda").json == {"error": "authentication_required"}

    for (email, _, professional_id, _), expected in zip(
        ACCOUNTS, [[existing, admin_appointment, limited_appointment], [existing], [limited_appointment]],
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
