from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
from datetime import date
import sqlite3
from threading import Barrier, Event

import pytest
from flask import request

from backend import booking, create_app
from test_panel import config, login, reserve


def path(id_, operation="reschedule"):
    return f"/api/appointments/{id_}/{operation}"


def stored(config):
    with closing(booking.connect(config["DATABASE"])) as db:
        return [dict(row) for row in db.execute("SELECT * FROM appointments ORDER BY id")]


@pytest.mark.parametrize("day", ["2026-06-01", "2026-06-02"])
def test_reschedule_choices_omit_only_exact_current_datetime(config, day):
    app = create_app(config)
    client = app.test_client()
    appointment = reserve(client, 1, "09:00")
    assert login(client, "admin@demo.test").status_code == 200
    before = config["DATABASE"].read_bytes()
    response = client.get(path(appointment["id"], "availability"), query_string={"date": day})
    assert response.status_code == 200
    assert (f"{day}T09:00" in response.json["slots"]) == (day != "2026-06-01")
    assert f"{day}T09:15" in response.json["slots"]
    assert config["DATABASE"].read_bytes() == before


@pytest.mark.parametrize(("email", "professional", "status"), [
    (None, 1, 401), ("limitado@demo.test", 1, 403), ("miembro@demo.test", 1, 403),
    ("miembro@demo.test", 2, 200), ("admin@demo.test", 1, 200),
])
def test_reschedule_permissions(config, email, professional, status):
    app = create_app(config)
    appointment = reserve(app.test_client(), professional, "09:00")
    client = app.test_client()
    if email:
        assert login(client, email).status_code == 200
    before = config["DATABASE"].read_bytes()
    available = client.get(path(appointment["id"], "availability"))
    assert available.status_code == status
    assert available.cache_control.no_store
    assert config["DATABASE"].read_bytes() == before
    response = client.post(path(appointment["id"]), json={"starts_at": "2026-06-01T10:00"})
    assert response.status_code == status
    if status != 200:
        assert config["DATABASE"].read_bytes() == before


def test_move_retired_service_preserves_every_other_column_and_releases_origin(config):
    app = create_app(config)
    public, admin = app.test_client(), app.test_client()
    appointment = reserve(public, 1, "09:00")
    assert login(admin, "admin@demo.test").status_code == 200
    original = stored(config)[0]
    availability = admin.get(path(appointment["id"], "availability")).json
    assert (availability["first_date"], availability["last_date"], availability["duration_minutes"]) == ("2026-06-01", "2026-06-30", 30)
    assert "2026-06-01T09:15" in availability["slots"]  # Self excluded in both queries.
    assert admin.put("/api/services/1", json={"name": "Changed", "price_clp": 999, "duration_minutes": 90}).status_code == 200
    assert admin.delete("/api/services/1", json={}).status_code == 204
    assert admin.post(path(appointment["id"]), json={"starts_at": "2026-06-01T09:15"}).json == {
        "id": appointment["id"], "starts_at": "2026-06-01T09:15", "ends_at": "2026-06-01T09:45",
    }
    changed = stored(config)[0]
    assert changed == {**original, "starts_at": "2026-06-01T09:15", "ends_at": "2026-06-01T09:45"}
    restarted = create_app(config).test_client()
    assert login(restarted, "admin@demo.test").status_code == 200
    assert restarted.get("/api/agenda").json["appointments"][0]["starts_at"] == changed["starts_at"]
    public_slots = public.get(f"/api/public/{booking.SLUG}/availability", query_string={
        "date": "2026-06-01", "service_id": 4, "professional_id": 1,
    }).json["slots"]
    assert "2026-06-01T09:15" not in public_slots
    assert admin.post(path(appointment["id"]), json={"starts_at": "2026-06-01T10:00"}).status_code == 200
    public_slots = public.get(f"/api/public/{booking.SLUG}/availability", query_string={
        "date": "2026-06-01", "service_id": 4, "professional_id": 1,
    }).json["slots"]
    assert "2026-06-01T09:00" in public_slots


@pytest.mark.parametrize("start", [None, 1, "bad", "2026-05-30T10:00", "2026-07-01T10:00",
                                      "2026-06-01T09:01", "2026-06-01T17:45", "2026-06-01T10:00Z",
                                      "2026-06-01T10:00:00"])
def test_invalid_move_preserves_database(config, start):
    app = create_app(config)
    client = app.test_client()
    appointment = reserve(client, 1, "09:00")
    login(client, "admin@demo.test")
    before = config["DATABASE"].read_bytes()
    response = client.post(path(appointment["id"]), json={"starts_at": start})
    assert (response.status_code, response.json) == (400, {"error": "invalid_slot"})
    assert config["DATABASE"].read_bytes() == before


@pytest.mark.parametrize("same_patient", [False, True])
def test_move_conflict_preserves_origin_and_availability_filters_it(config, same_patient):
    app = create_app(config)
    client = app.test_client()
    appointment = reserve(client, 1, "09:00")
    # A different professional can still conflict through the persisted patient identity.
    if same_patient:
        assert client.post(f"/api/public/{booking.SLUG}/appointments", json={
            "professional_id": 2, "service_id": 1, "expected_price_clp": 25000,
            "starts_at": "2026-06-01T10:00", "patient_name": "Patient", "patient_email": "patient@example.test",
            "patient_phone": "555", "patient_rut": "1-9", "terms_accepted": True, "terms_version": 1,
        }).status_code == 201
    else:
        reserve(client, 1, "10:00")
    login(client, "admin@demo.test")
    before = config["DATABASE"].read_bytes()
    slots = client.get(path(appointment["id"], "availability")).json["slots"]
    assert "2026-06-01T10:00" not in slots
    assert "2026-06-01T10:30" in slots
    response = client.post(path(appointment["id"]), json={"starts_at": "2026-06-01T10:00"})
    assert response.status_code == 409
    assert response.json == {"error": "slot_unavailable"}
    assert config["DATABASE"].read_bytes() == before
    assert client.post(path(2, "cancel"), json={}).status_code == 200
    assert client.post(path(appointment["id"]), json={"starts_at": "2026-06-01T10:00"}).status_code == 200


def test_cancelled_missing_and_nonjson_moves(config):
    app = create_app(config)
    client = app.test_client()
    appointment = reserve(client, 1, "09:00")
    login(client, "admin@demo.test")
    assert client.post(path(appointment["id"]), data="starts_at=2026-06-01T10:00").status_code == 415
    assert client.post(path(appointment["id"]), json=[]).status_code == 400
    assert client.post(path(999), json={}).status_code == 404
    assert client.get(path(999, "availability")).status_code == 404
    assert client.post(path(appointment["id"], "cancel"), json={}).status_code == 200
    before = config["DATABASE"].read_bytes()
    for operation in ("availability", "reschedule"):
        response = client.get(path(appointment["id"], operation)) if operation == "availability" else client.post(path(appointment["id"]), json={"starts_at": "2026-06-01T10:00"})
        assert (response.status_code, response.json) == (409, {"error": "appointment_already_cancelled"})
    assert config["DATABASE"].read_bytes() == before


def test_move_waits_for_latest_settings_and_keeps_origin(config, monkeypatch):
    app = create_app(config)
    client = app.test_client()
    appointment = reserve(client, 1, "09:00")
    login(client, "admin@demo.test")
    attempted = Event()
    real_connect = booking.connect

    def traced_connect(path_):
        db = real_connect(path_)
        db.set_trace_callback(lambda sql: attempted.set() if sql == "BEGIN IMMEDIATE" else None)
        return db

    with ThreadPoolExecutor(max_workers=1) as pool:
        with closing(real_connect(config["DATABASE"])) as writer:
            writer.execute("BEGIN IMMEDIATE")
            writer.execute("UPDATE center_settings SET opens_at = '11:00' WHERE id = 1")
            monkeypatch.setattr(booking, "connect", traced_connect)
            pending = pool.submit(client.post, path(appointment["id"]), json={"starts_at": "2026-06-01T10:00"})
            assert attempted.wait(3)
            assert not pending.done()
            writer.commit()
            response = pending.result(timeout=5)
    assert (response.status_code, response.json) == (400, {"error": "invalid_slot"})
    assert stored(config)[0]["starts_at"] == "2026-06-01T09:00"


def test_move_uses_current_grid_and_next_month_at_year_boundary(config):
    app = create_app(config)
    client = app.test_client()
    appointment = reserve(client, 1, "09:00")
    login(client, "admin@demo.test")
    app.config["TODAY"] = lambda: date(2026, 12, 31)
    settings = client.get("/api/center-settings").json
    assert client.put("/api/center-settings", json={**settings, "opens_at": "10:05", "closes_at": "11:00"}).status_code == 200
    result = client.get(path(appointment["id"], "availability")).json
    assert result == {"date": "2027-01-01", "first_date": "2027-01-01", "last_date": "2027-01-31",
                      "duration_minutes": 30, "slots": ["2027-01-01T10:05", "2027-01-01T10:20"]}
    before = config["DATABASE"].read_bytes()
    for day in ("bad", "2026-12-31", "2027-02-01"):
        assert client.get(path(appointment["id"], "availability"), query_string={"date": day}).status_code == 400
    assert config["DATABASE"].read_bytes() == before
    assert client.post(path(appointment["id"]), json={"starts_at": result["slots"][0]}).status_code == 200


def test_failed_update_rolls_back_and_busy_move_leaves_original(config, monkeypatch):
    app = create_app(config)
    client = app.test_client()
    appointment = reserve(client, 1, "09:00")
    login(client, "admin@demo.test")
    with closing(booking.connect(config["DATABASE"])) as db, db:
        db.execute("""CREATE TRIGGER reject_move BEFORE UPDATE OF starts_at ON appointments
                      BEGIN SELECT RAISE(ABORT, 'test storage failure'); END""")
    before = stored(config)
    with pytest.raises(sqlite3.IntegrityError, match="test storage failure"):
        client.post(path(appointment["id"]), json={"starts_at": "2026-06-01T10:00"})
    assert stored(config) == before
    real_connect = booking.connect

    def no_wait(path_):
        db = real_connect(path_)
        db.execute("PRAGMA busy_timeout = 0")
        return db

    with closing(real_connect(config["DATABASE"])) as writer:
        writer.execute("BEGIN IMMEDIATE")
        monkeypatch.setattr(booking, "connect", no_wait)
        response = client.post(path(appointment["id"]), json={"starts_at": "2026-06-01T10:00"})
        assert (response.status_code, response.json) == (503, {"error": "reschedule_busy"})
        assert response.headers["Retry-After"] == "1"
    assert stored(config) == before


def test_move_and_new_booking_cannot_win_same_destination(config):
    app = create_app(config)
    barrier = None

    @app.before_request
    def synchronize_writers():
        if barrier is not None and request.method == "POST":
            barrier.wait(timeout=5)

    staff = app.test_client()
    appointment = reserve(staff, 1, "09:00")
    login(staff, "admin@demo.test")
    barrier = Barrier(2)
    with ThreadPoolExecutor(max_workers=2) as pool:
        move = pool.submit(staff.post, path(appointment["id"]), json={"starts_at": "2026-06-01T10:00"})
        new = pool.submit(app.test_client().post, f"/api/public/{booking.SLUG}/appointments", json={
            "professional_id": 1, "service_id": 1, "expected_price_clp": 25000,
            "starts_at": "2026-06-01T10:00", "patient_name": "Other", "patient_email": "other@example.test",
            "patient_phone": "555", "patient_rut": "2-7", "terms_accepted": True, "terms_version": 1,
        })
        responses = [move.result(timeout=10), new.result(timeout=10)]
    assert sum(response.status_code in (200, 201) for response in responses) == 1
    assert sum(response.status_code == 409 for response in responses) == 1
    rows = stored(config)
    assert sum(row["starts_at"] == "2026-06-01T10:00" for row in rows) == 1
    if responses[0].status_code == 409:
        assert rows[0]["starts_at"] == "2026-06-01T09:00"


def test_same_patient_moves_across_professionals_have_one_winner(config):
    app = create_app(config)
    barrier = None

    @app.before_request
    def synchronize_moves():
        if barrier is not None and request.path.endswith("/reschedule"):
            barrier.wait(timeout=5)

    clients = []
    for professional, hour in [(1, "09:00"), (2, "10:00")]:
        client = app.test_client()
        booked = client.post(f"/api/public/{booking.SLUG}/appointments", json={
            "professional_id": professional, "service_id": 1, "expected_price_clp": 25000,
            "starts_at": f"2026-06-02T{hour}", "patient_name": "Probe", "patient_email": "probe@example.test",
            "patient_phone": "555", "patient_rut": "1-9", "terms_accepted": True, "terms_version": 1,
        })
        assert booked.status_code == 201
        assert login(client, "admin@demo.test").status_code == 200
        clients.append((client, booked.json["id"], hour))

    barrier = Barrier(2)
    with ThreadPoolExecutor(max_workers=2) as pool:
        futures = [pool.submit(client.post, path(id_), json={"starts_at": "2026-06-02T11:00"})
                   for client, id_, _ in clients]
        responses = [future.result(timeout=10) for future in futures]
    assert sorted(response.status_code for response in responses) == [200, 409]
    loser = next(response for response in responses if response.status_code == 409)
    assert loser.json == {"error": "slot_unavailable"}
    rows = {row["id"]: row["starts_at"] for row in stored(config)}
    for (_, id_, original_hour), response in zip(clients, responses):
        expected = "11:00" if response.status_code == 200 else original_hour
        assert rows[id_] == f"2026-06-02T{expected}"
