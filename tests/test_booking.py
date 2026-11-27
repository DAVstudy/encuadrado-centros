import sqlite3
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
from datetime import date
from threading import Event

import pytest
from flask import request

import backend
from backend import booking, create_app


PROFILE = "/api/public/centro-bienestar"
DAY = "2027-01-04"
BOOKING = {
    "service_id": 1,
    "professional_id": 1,
    "starts_at": f"{DAY}T09:00",
    "patient_name": "Demo Patient",
    "patient_email": "patient@example.test",
    "patient_phone": "+56912345678",
}


@pytest.fixture
def app(tmp_path):
    return create_app({
        "TESTING": True,
        "DATABASE": tmp_path / "test.sqlite3",
        "TODAY": lambda: date(2026, 12, 31),
    })


def available(client, **overrides):
    query = {"date": DAY, "service_id": 1, "professional_id": 1, **overrides}
    response = client.get(f"{PROFILE}/availability", query_string=query)
    assert response.status_code == 200
    return response.json["slots"]


@pytest.mark.parametrize("legacy_names", [
    None,
    ("General consultation", "Physical therapy", "Nutrition consultation", "Follow-up", "Wellness assessment"),
    ("Consulta general", "Kinesiología", "Consulta nutricional", "Consulta de seguimiento", "Evaluación de bienestar"),
])
def test_public_booking_offers_the_current_demo_catalog(app, legacy_names):
    if legacy_names is not None:
        with closing(sqlite3.connect(app.config["DATABASE"])) as db, db:
            db.executemany("UPDATE services SET name = ? WHERE id = ?", zip(legacy_names, range(1, 6)))

    client = app.test_client()
    profile = client.get(PROFILE).json
    assert profile["description"] == "Reserva un servicio con nuestros profesionales de bienestar."
    assert [service["name"] for service in profile["services"]] == [
        "Sesión Psicológica", "Sesión Nutricional", "Sesión Kinesiológica", "Sesión Acupuntura",
        "Sesión Biomagnetismo",
    ]
    confirmation = client.post(f"{PROFILE}/appointments", json=BOOKING)
    assert confirmation.status_code == 201
    assert confirmation.json["service_name"] == "Sesión Psicológica"
    with closing(sqlite3.connect(app.config["DATABASE"])) as db:
        names = tuple(name for (name,) in db.execute("SELECT name FROM services ORDER BY id"))
        assert names == (legacy_names or tuple(service["name"] for service in profile["services"]))
        assert db.execute("SELECT service_name FROM appointments").fetchone() == ("Sesión Psicológica",)


def test_public_booking_survives_app_restart(app):
    client = app.test_client()
    profile = client.get(PROFILE).json
    assert len(profile["services"]) >= 5
    assert len(profile["professionals"]) == 3
    assert (profile["first_date"], profile["last_date"]) == ("2027-01-01", "2027-01-31")
    assert BOOKING["starts_at"] in available(client)

    response = client.post(f"{PROFILE}/appointments", json=BOOKING)
    assert response.status_code == 201
    assert response.json == {
        "id": response.json["id"],
        "starts_at": BOOKING["starts_at"],
        "ends_at": f"{DAY}T09:30",
        "service_name": profile["services"][0]["name"],
        "price_clp": profile["services"][0]["price_clp"],
        "professional_name": profile["professionals"][0]["name"],
    }
    restarted = create_app(app.config).test_client()
    assert available(restarted)[:1] == [f"{DAY}T09:30"]
    assert BOOKING["starts_at"] in available(restarted, professional_id=2)
    assert available(restarted, service_id=2)[-1] == f"{DAY}T17:15"
    with closing(sqlite3.connect(app.config["DATABASE"])) as db:
        assert db.execute(
            """SELECT patient_name, patient_email, patient_phone, starts_at, ends_at,
                      service_name, price_clp FROM appointments WHERE id = ?""",
            (response.json["id"],),
        ).fetchone() == (
            BOOKING["patient_name"], BOOKING["patient_email"], BOOKING["patient_phone"],
            response.json["starts_at"], response.json["ends_at"], response.json["service_name"],
            response.json["price_clp"],
        )


def test_booking_window_uses_server_local_date(tmp_path, monkeypatch):
    class FrozenLocalDate(date):
        @classmethod
        def today(cls):
            return cls(2040, 1, 31)

    monkeypatch.setattr(backend, "date", FrozenLocalDate, raising=False)
    client = create_app({"TESTING": True, "DATABASE": tmp_path / "center.sqlite3"}).test_client()
    profile = client.get(PROFILE).json
    assert (profile["first_date"], profile["last_date"]) == ("2040-02-01", "2040-02-29")
    assert client.post(f"{PROFILE}/appointments", json={
        **BOOKING, "starts_at": "2040-03-01T09:00",
    }).status_code == 400
    assert client.post(f"{PROFILE}/appointments", json={
        **BOOKING, "starts_at": "2040-02-01T09:00",
    }).status_code == 201


@pytest.mark.parametrize("second_start", ["09:00", "09:15"])
def test_concurrent_requests_can_only_book_one_overlapping_slot(app, second_start, monkeypatch):
    first_checked, second_attempting, release_first = Event(), Event(), Event()
    first_email, second_email = "first@example.test", "second@example.test"
    real_connect, real_overlapping = booking.connect, booking.overlapping

    def connect(path):
        db = real_connect(path)
        if request.get_json()["patient_email"] == second_email:
            db.set_trace_callback(lambda sql: second_attempting.set() if sql == "BEGIN IMMEDIATE" else None)
        return db

    def overlapping(db, *args):
        rows = real_overlapping(db, *args)
        if request.get_json()["patient_email"] == first_email:
            first_checked.set()
            assert release_first.wait(4)
        return rows

    def confirm(start, email):
        return app.test_client().post(f"{PROFILE}/appointments", json={
            **BOOKING, "starts_at": f"{DAY}T{start}", "patient_email": email,
        })

    monkeypatch.setattr(booking, "connect", connect)
    monkeypatch.setattr(booking, "overlapping", overlapping)
    with ThreadPoolExecutor(max_workers=2) as pool:
        first = pool.submit(confirm, "09:00", first_email)
        try:
            # Pause the first request after its overlap query and before its INSERT.
            assert first_checked.wait(3)
            with closing(sqlite3.connect(app.config["DATABASE"], timeout=0)) as db:
                with pytest.raises(sqlite3.OperationalError) as error:
                    db.execute("BEGIN IMMEDIATE")
                assert error.value.sqlite_errorcode == sqlite3.SQLITE_BUSY
            second = pool.submit(confirm, second_start, second_email)
            assert second_attempting.wait(3)
            assert not second.done()
        finally:
            release_first.set()
        winner, conflict = first.result(timeout=6), second.result(timeout=6)

    assert winner.status_code == 201
    assert (conflict.status_code, conflict.json) == (409, {"error": "slot_unavailable"})
    with closing(sqlite3.connect(app.config["DATABASE"])) as db:
        assert db.execute("SELECT id, starts_at, patient_email FROM appointments").fetchall() == [
            (winner.json["id"], BOOKING["starts_at"], first_email),
        ]


def test_h1_does_not_expose_login_or_internal_schedule(app):
    client = app.test_client()
    assert client.get("/login").status_code == 404
    assert client.post("/api/login", json={}).status_code == 404
    assert client.get("/agenda").status_code == 404
    assert client.get("/api/appointments").status_code == 404
    assert client.get(f"{PROFILE}/appointments").status_code == 405


@pytest.mark.parametrize("invalid_fields", [
    {"starts_at": "2026-12-31T09:00"},
    {"starts_at": "2027-02-01T09:00"},
    {"starts_at": f"{DAY}T09:01"},
    {"starts_at": f"{DAY}T17:45"},
    {"professional_id": True},
    {"service_id": 99},
    {"patient_name": " "},
    {"patient_email": "invalid"},
    {"patient_phone": " "},
])
def test_confirmation_rejects_invalid_input_without_writing(app, invalid_fields):
    response = app.test_client().post(f"{PROFILE}/appointments", json={**BOOKING, **invalid_fields})
    assert response.status_code == 400
    with closing(sqlite3.connect(app.config["DATABASE"])) as db:
        assert db.execute("SELECT count(*) FROM appointments").fetchone() == (0,)
