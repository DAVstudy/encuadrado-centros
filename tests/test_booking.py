import hmac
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
    "expected_price_clp": 25000,
    "professional_id": 1,
    "starts_at": f"{DAY}T09:00",
    "patient_name": "Demo Patient",
    "patient_email": "patient@example.test",
    "patient_phone": "+56912345678",
    "patient_rut": "12.345.678-5",
    "terms_accepted": True,
    "terms_version": 1,
}
RUT_KEY = "test-only-patient-rut-key"
SETTINGS = "/api/center-settings"
UPDATED_CENTER = {
    "name": "Centro Armonía", "description": "á" * 400,
    "opens_at": "10:05", "closes_at": "11:00",
}


def test_initial_terms_read_as_center_policy_without_demo_instructions(app):
    terms = app.test_client().get(PROFILE).json["terms_text"]
    assert terms.startswith("Términos y condiciones de reserva — Centro Bienestar\n")
    for word in ("demo", "ficticio", "ficticios", "instalación", "identificador protegido", "versión"):
        assert word not in terms.lower()
    for section in ("1. Agendamiento", "2. Cambios, cancelaciones y puntualidad", "3. Protección de datos personales"):
        assert terms.count(section) == 1


@pytest.mark.parametrize("acceptance", [None, False, 1, "true", [], {}])
def test_booking_requires_exact_terms_acceptance(app, acceptance):
    client = app.test_client()
    payload = {**BOOKING, "terms_accepted": acceptance}
    if acceptance is None:
        payload.pop("terms_accepted")
    response = client.post(f"{PROFILE}/appointments", json=payload)
    assert (response.status_code, response.json) == (400, {"error": "terms_acceptance_required"})
    with closing(booking.connect(app.config["DATABASE"])) as db:
        assert db.execute("SELECT count(*) FROM appointments").fetchone()[0] == 0


def test_terms_versions_snapshots_and_restart(center_app):
    from datetime import datetime, timezone

    admin = center_client(center_app, "admin")
    public = center_app.test_client()
    original = public.get(PROFILE).json
    before = datetime.now(timezone.utc)
    assert public.post(f"{PROFILE}/appointments", json=BOOKING).status_code == 201
    terms = "  Condiciones nuevas\n<script>alert('texto seguro')</script>\nAvisar con 24 horas.  "
    settings = admin.get(SETTINGS).json
    saved = admin.put(SETTINGS, json={**settings, "terms_text": terms, "terms_version": 999})
    assert saved.status_code == 200
    assert (saved.json["terms_text"], saved.json["terms_version"]) == (terms, 2)
    assert admin.put(SETTINGS, json=saved.json).json == saved.json
    restarted = create_app(center_app.config).test_client()
    assert restarted.get(PROFILE).json["terms_text"] == terms
    payload = {**BOOKING, "starts_at": f"{DAY}T10:00"}
    stale = restarted.post(f"{PROFILE}/appointments", json=payload)
    assert (stale.status_code, stale.json) == (409, {
        "error": "terms_changed", "terms_text": terms, "terms_version": 2,
    })
    for version in (None, True, "2", 2.0):
        invalid = restarted.post(f"{PROFILE}/appointments", json={**payload, "terms_version": version})
        assert invalid.status_code == 400
        assert invalid.json == {"error": "invalid_terms_version"}
    with closing(booking.connect(center_app.config["DATABASE"])) as db:
        rows = db.execute("SELECT terms_text, terms_version, terms_accepted_at FROM appointments").fetchall()
        assert len(rows) == 1
        assert tuple(rows[0])[:2] == (original["terms_text"], 1)
        assert before <= datetime.fromisoformat(rows[0]["terms_accepted_at"]) <= datetime.now(timezone.utc)
    assert restarted.post(f"{PROFILE}/appointments", json={**payload, "terms_version": 2}).status_code == 201
    with closing(booking.connect(center_app.config["DATABASE"])) as db:
        assert tuple(db.execute("SELECT terms_text, terms_version FROM appointments WHERE id = 2").fetchone()) == (terms, 2)


@pytest.mark.parametrize("text", [None, "", " \n ", "x" * 10001, "bad\x00text", "\ud800"])
def test_invalid_terms_do_not_change_settings(center_app, text):
    admin = center_client(center_app, "admin")
    before = admin.get(SETTINGS).json
    response = admin.put(SETTINGS, json={**before, "terms_text": text})
    assert (response.status_code, response.json) == (400, {"error": "invalid_terms"})
    assert admin.get(SETTINGS).json == before


def test_terms_migrate_legacy_database_without_fabricating_consent(center_app):
    client = center_client(center_app, "admin")
    assert client.post(f"{PROFILE}/appointments", json=BOOKING).status_code == 201
    agenda = client.get("/api/agenda").json
    with closing(booking.connect(center_app.config["DATABASE"])) as db, db:
        accounts = [tuple(row) for row in db.execute("SELECT * FROM accounts")]
        for column in ("terms_text", "terms_version", "terms_accepted_at"):
            db.execute(f"ALTER TABLE appointments DROP COLUMN {column}")
        for column in ("terms_text", "terms_version"):
            db.execute(f"ALTER TABLE center_settings DROP COLUMN {column}")
    for _ in range(2):
        restarted = create_app(center_app.config)
        assert restarted.config["BOOKING_READY"]
        assert center_client(restarted, "admin").get("/api/agenda").json == agenda
    with closing(booking.connect(center_app.config["DATABASE"])) as db:
        assert tuple(db.execute("SELECT terms_text, terms_version, terms_accepted_at FROM appointments").fetchone()) == (None, None, None)
        assert [tuple(row) for row in db.execute("SELECT * FROM accounts")] == accounts
        assert db.execute("SELECT name FROM center_settings").fetchone()[0] == "Centro Bienestar"


def test_boundary_terms_ignore_forged_snapshot_and_survive_cancel(center_app):
    from datetime import datetime, timezone

    admin = center_client(center_app, "admin")
    settings = admin.get(SETTINGS).json
    prefix, suffix = ' \t<script>"&</script>\r\n', "\n "
    text = prefix + "á" * (10000 - len(prefix) - len(suffix)) + suffix
    saved = admin.put(SETTINGS, json={**settings, "terms_text": text})
    assert saved.status_code == 200
    assert saved.json["terms_text"] == text
    version = saved.json["terms_version"]
    before = datetime.now(timezone.utc)
    booked = center_app.test_client().post(f"{PROFILE}/appointments", json={
        **BOOKING, "terms_version": version, "terms_text": "forged", "terms_accepted_at": "1900-01-01",
    })
    assert booked.status_code == 201

    def snapshot():
        with closing(booking.connect(center_app.config["DATABASE"])) as db:
            return tuple(db.execute(
                """SELECT terms_text, terms_version, terms_accepted_at FROM appointments WHERE id = ?""",
                (booked.json["id"],),
            ).fetchone())

    accepted = snapshot()
    assert accepted[:2] == (text, version)
    assert before <= datetime.fromisoformat(accepted[2]) <= datetime.now(timezone.utc)
    assert admin.post(f"/api/appointments/{booked.json['id']}/cancel", json={}).status_code == 200
    assert snapshot() == accepted


@pytest.fixture
def app(tmp_path):
    return create_app({
        "TESTING": True,
        "DATABASE": tmp_path / "test.sqlite3",
        "TODAY": lambda: date(2026, 12, 31),
        "PATIENT_RUT_KEY": RUT_KEY,
    })


def available(client, **overrides):
    query = {"date": DAY, "service_id": 1, "professional_id": 1, **overrides}
    response = client.get(f"{PROFILE}/availability", query_string=query)
    assert response.status_code == 200
    return response.json["slots"]


@pytest.fixture
def center_app(app, monkeypatch):
    monkeypatch.setenv("ENCUADRADO_DEMO_PASSWORD", "center-test-password")
    return create_app({**app.config, "SECRET_KEY": "center-test-secret"})


def center_client(app, role):
    client = app.test_client()
    if role:
        assert client.post("/api/session", json={
            "email": f"{role}@demo.test", "password": "center-test-password",
        }).status_code == 200
    return client


@pytest.mark.parametrize(("role", "read_status", "write_status"), [
    (None, 401, 401), ("miembro", 403, 403), ("limitado", 200, 403),
])
def test_center_settings_read_and_write_permissions(center_app, role, read_status, write_status):
    client = center_client(center_app, role)
    baseline = client.get(PROFILE).json
    snapshot = center_app.config["DATABASE"].read_bytes()
    response = client.get(SETTINGS)
    assert response.status_code == read_status
    assert client.head(SETTINGS).status_code == read_status
    if read_status == 200:
        assert response.json == {key: baseline[key] for key in ("name", "description", "opens_at", "closes_at", "terms_text", "terms_version")}
        assert response.cache_control.no_store
    assert client.put(SETTINGS, json={**UPDATED_CENTER, "terms_text": "Unauthorized terms"}).status_code == write_status
    assert client.get(PROFILE).json == baseline
    assert center_app.config["DATABASE"].read_bytes() == snapshot


@pytest.mark.parametrize(("fields", "error"), [
    ({"name": "  "}, "invalid_name"),
    ({"description": "a" * 401}, "invalid_description"),
    ({"description": None}, "invalid_description"),
    ({"opens_at": "9:00"}, "invalid_schedule"),
    ({"closes_at": "24:00"}, "invalid_schedule"),
    ({"closes_at": "10:05"}, "invalid_schedule"),
    ({"closes_at": "09:00"}, "invalid_schedule"),
])
def test_invalid_center_settings_leave_public_profile_unchanged(center_app, fields, error):
    admin = center_client(center_app, "admin")
    baseline = admin.get(PROFILE).json
    response = admin.put(SETTINGS, json={**UPDATED_CENTER, **fields})
    assert response.status_code == 400
    assert response.json == {"error": error}
    assert admin.get(PROFILE).json == baseline


def test_center_settings_persist_and_change_only_new_bookings(center_app):
    admin = center_client(center_app, "admin")
    public = center_app.test_client()
    initial = admin.get(SETTINGS)
    assert initial.status_code == 200
    assert initial.json == {
        "name": "Centro Bienestar", "description": "Reserva un servicio con nuestros profesionales de bienestar.",
        "opens_at": "09:00", "closes_at": "18:00",
        "terms_text": booking.DEFAULT_TERMS, "terms_version": 1,
    }
    assert BOOKING["starts_at"] in available(public)
    previous = public.post(f"{PROFILE}/appointments", json=BOOKING)
    assert previous.status_code == 201
    before = admin.get("/api/agenda").json

    saved = admin.put(SETTINGS, json=UPDATED_CENTER)
    assert saved.status_code == 200
    assert saved.json == {**UPDATED_CENTER, "terms_text": booking.DEFAULT_TERMS, "terms_version": 1}
    assert admin.get(SETTINGS).json == saved.json
    assert admin.get("/api/agenda").json == before

    restarted = create_app(center_app.config).test_client()
    profile = restarted.get(PROFILE)
    assert profile.status_code == 200
    assert {key: profile.json[key] for key in UPDATED_CENTER} == UPDATED_CENTER
    assert available(restarted) == [f"{DAY}T10:05", f"{DAY}T10:20"]
    for time in ("09:00", "10:35"):
        rejected = restarted.post(f"{PROFILE}/appointments", json={**BOOKING, "starts_at": f"{DAY}T{time}"})
        assert rejected.status_code == 400
        assert rejected.json == {"error": "invalid_slot"}
    assert admin.get("/api/agenda").json == before
    with closing(booking.connect(center_app.config["DATABASE"])) as db:
        assert [tuple(row) for row in db.execute("SELECT id, starts_at, ends_at, service_name, price_clp FROM appointments")] == [
            tuple(previous.json[key] for key in ("id", "starts_at", "ends_at", "service_name", "price_clp")),
        ]
    confirmed = restarted.post(f"{PROFILE}/appointments", json={**BOOKING, "starts_at": f"{DAY}T10:05"})
    assert confirmed.status_code == 201
    assert confirmed.json["ends_at"] == f"{DAY}T10:35"


@pytest.mark.parametrize("legacy_names", [
    None,
    ("General consultation", "Physical therapy", "Nutrition consultation", "Follow-up", "Wellness assessment"),
    ("Consulta general", "Kinesiología", "Consulta nutricional", "Consulta de seguimiento", "Evaluación de bienestar"),
])
def test_public_booking_offers_the_current_demo_catalog(app, legacy_names):
    if legacy_names is not None:
        existing = app.test_client().post(f"{PROFILE}/appointments", json=BOOKING)
        assert existing.status_code == 201
        with closing(sqlite3.connect(app.config["DATABASE"])) as db, db:
            db.executemany("UPDATE services SET name = ? WHERE id = ?", zip(legacy_names, range(1, 6)))
            db.execute("UPDATE appointments SET service_name = ? WHERE id = ?", (legacy_names[0], existing.json["id"]))
            db.execute("PRAGMA user_version = 0")
            snapshot = db.execute("SELECT * FROM appointments").fetchone()
        app = create_app(app.config)
        with closing(sqlite3.connect(app.config["DATABASE"])) as db:
            assert db.execute("SELECT * FROM appointments").fetchone() == snapshot

    client = app.test_client()
    profile = client.get(PROFILE).json
    assert profile["description"] == "Reserva un servicio con nuestros profesionales de bienestar."
    assert [service["name"] for service in profile["services"]] == [
        "Sesión Psicológica", "Sesión Nutricional", "Sesión Kinesiológica", "Sesión Acupuntura",
        "Sesión Biomagnetismo",
    ]
    confirmation = client.post(f"{PROFILE}/appointments", json={**BOOKING, "starts_at": f"{DAY}T10:00"})
    assert confirmation.status_code == 201
    assert confirmation.json["service_name"] == "Sesión Psicológica"
    with closing(sqlite3.connect(app.config["DATABASE"])) as db:
        names = tuple(name for (name,) in db.execute("SELECT name FROM services ORDER BY id"))
        assert names == tuple(service["name"] for service in profile["services"])
        assert db.execute("SELECT service_name FROM appointments WHERE id = ?",
                          (confirmation.json["id"],)).fetchone() == ("Sesión Psicológica",)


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
    client = create_app({"TESTING": True, "DATABASE": tmp_path / "center.sqlite3",
                         "PATIENT_RUT_KEY": RUT_KEY}).test_client()
    profile = client.get(PROFILE).json
    assert (profile["first_date"], profile["last_date"]) == ("2040-02-01", "2040-02-29")
    assert client.post(f"{PROFILE}/appointments", json={
        **BOOKING, "starts_at": "2040-03-01T09:00",
    }).status_code == 400
    assert client.post(f"{PROFILE}/appointments", json={
        **BOOKING, "starts_at": "2040-02-01T09:00",
    }).status_code == 201


@pytest.mark.parametrize("second_start", ["09:00", "09:15"])
@pytest.mark.parametrize("second_professional", [1, 2])
def test_concurrent_requests_can_only_book_one_overlapping_slot(app, second_start, second_professional,
                                                               monkeypatch):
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

    def confirm(start, email, professional):
        return app.test_client().post(f"{PROFILE}/appointments", json={
            **BOOKING, "starts_at": f"{DAY}T{start}", "patient_email": email, "professional_id": professional,
        })

    monkeypatch.setattr(booking, "connect", connect)
    monkeypatch.setattr(booking, "overlapping", overlapping)
    with ThreadPoolExecutor(max_workers=2) as pool:
        first = pool.submit(confirm, "09:00", first_email, 1)
        try:
            # Pause the first request after its overlap query and before its INSERT.
            assert first_checked.wait(3)
            with closing(sqlite3.connect(app.config["DATABASE"], timeout=0)) as db:
                with pytest.raises(sqlite3.OperationalError) as error:
                    db.execute("BEGIN IMMEDIATE")
                assert error.value.sqlite_errorcode == sqlite3.SQLITE_BUSY
            second = pool.submit(confirm, second_start, second_email, second_professional)
            assert second_attempting.wait(3)
            assert not second.done()
        finally:
            release_first.set()
        winner, conflict = first.result(timeout=6), second.result(timeout=6)

    assert winner.status_code == 201
    expected = {"error": "slot_unavailable"}
    if second_professional != 1:
        expected["reason"] = "patient_overlap"
    assert (conflict.status_code, conflict.json) == (409, expected)
    with closing(sqlite3.connect(app.config["DATABASE"])) as db:
        assert db.execute("SELECT id, starts_at, patient_email FROM appointments").fetchall() == [
            (winner.json["id"], BOOKING["starts_at"], first_email),
        ]


@pytest.mark.parametrize("rut", [None, "12.345.678-9", "１２３４５６７８-5"])
def test_booking_rejects_invalid_rut(app, rut):
    payload = dict(BOOKING)
    if rut is None:
        del payload["patient_rut"]
    else:
        payload["patient_rut"] = rut
    response = app.test_client().post(f"{PROFILE}/appointments", json=payload)
    assert (response.status_code, response.json) == (400, {"error": "invalid_rut"})
    with closing(booking.connect(app.config["DATABASE"])) as db:
        assert db.execute("SELECT count(*) FROM appointments").fetchone()[0] == 0


def test_patient_overlap_uses_declared_rut_not_email_and_ignores_cancelled(center_app):
    url = f"{PROFILE}/appointments"
    client = center_app.test_client()
    first = client.post(url, json={**BOOKING, "patient_rut": "123.456-0"})
    assert first.status_code == 201
    assert not {"patient_rut", "patient_rut_digest"} & first.json.keys()
    payload = {**BOOKING, "patient_rut": "1234560", "service_id": 2, "professional_id": 2,
               "expected_price_clp": 35000,
               "patient_email": "different@example.test"}
    restarted = create_app(center_app.config).test_client()
    before = center_app.config["DATABASE"].read_bytes()
    conflict = restarted.post(url, json=payload)
    assert (conflict.status_code, conflict.json) == (
        409, {"error": "slot_unavailable", "reason": "patient_overlap"},
    )
    assert center_app.config["DATABASE"].read_bytes() == before
    distinct = client.post(url, json={**BOOKING, "professional_id": 3, "patient_rut": "6-k"})
    assert distinct.status_code == 201
    consecutive = client.post(url, json={**payload, "starts_at": f"{DAY}T09:30"})
    assert consecutive.status_code == 201
    admin = center_client(center_app, "admin")
    assert admin.post(f"/api/appointments/{first.json['id']}/cancel", json={}).status_code == 200
    assert client.post(url, json={**payload, "service_id": 1, "expected_price_clp": 25000}).status_code == 201
    agenda = admin.get("/api/agenda").json["appointments"]
    assert all(not {"patient_rut", "patient_rut_digest"} & row.keys() for row in agenda)
    with closing(booking.connect(center_app.config["DATABASE"])) as db:
        digests = [row[0] for row in db.execute("SELECT patient_rut_digest FROM appointments ORDER BY id")]
        same_patient = hmac.digest(RUT_KEY.encode(), b"123456-0", "sha256")
        other_patient = hmac.digest(RUT_KEY.encode(), b"6-K", "sha256")
        assert digests == [same_patient, other_patient, same_patient, same_patient]
    assert b"1234560" not in center_app.config["DATABASE"].read_bytes()
    assert b"123.456-0" not in center_app.config["DATABASE"].read_bytes()


def test_booking_fails_closed_without_rut_key(app):
    app.config["PATIENT_RUT_KEY"] = None
    response = app.test_client().post(f"{PROFILE}/appointments", json=BOOKING)
    assert (response.status_code, response.json) == (503, {"error": "booking_unavailable"})
    with closing(booking.connect(app.config["DATABASE"])) as db:
        assert db.execute("SELECT count(*) FROM appointments").fetchone()[0] == 0
    app.config["PATIENT_RUT_KEY"] = RUT_KEY
    confirmed = app.test_client().post(f"{PROFILE}/appointments", json=BOOKING)
    assert confirmed.status_code == 201
    with closing(booking.connect(app.config["DATABASE"])) as db:
        assert db.execute("SELECT count(*) FROM appointments").fetchone()[0] == 1


def test_price_change_requires_confirmation_of_current_price(center_app):
    public = center_app.test_client()
    admin = center_client(center_app, "admin")
    url = f"{PROFILE}/appointments"
    service = public.get(PROFILE).json["services"][0]
    stale = {**BOOKING, "expected_price_clp": service["price_clp"]}
    changes = {key: service[key] for key in ("name", "duration_minutes")}
    assert admin.put("/api/services/1", json={**changes, "price_clp": 30000}).status_code == 200
    assert admin.put("/api/services/1", json={**changes, "price_clp": 0}).status_code == 200

    before = center_app.config["DATABASE"].read_bytes()
    for prior_price in (stale["expected_price_clp"], 30000):
        response = public.post(url, json={**stale, "expected_price_clp": prior_price})
        assert (response.status_code, response.json) == (409, {"error": "price_changed", "price_clp": 0})
    missing = dict(stale)
    del missing["expected_price_clp"]
    for payload in (missing, {**stale, "expected_price_clp": False}, {**stale, "expected_price_clp": "0"}):
        response = public.post(url, json=payload)
        assert (response.status_code, response.json) == (400, {"error": "invalid_expected_price"})
    assert center_app.config["DATABASE"].read_bytes() == before
    with closing(booking.connect(center_app.config["DATABASE"])) as db:
        assert db.execute("SELECT count(*) FROM appointments").fetchone()[0] == 0

    accepted = public.post(url, json={**stale, "expected_price_clp": 0})
    assert accepted.status_code == 201 and accepted.json["price_clp"] == 0
    with closing(booking.connect(center_app.config["DATABASE"])) as db:
        assert [tuple(row) for row in db.execute("SELECT price_clp, patient_email FROM appointments")] == [
            (0, BOOKING["patient_email"]),
        ]


def test_public_booking_does_not_expose_appointment_listing(app):
    client = app.test_client()
    assert client.get("/api/appointments").status_code == 404
    assert client.get(f"{PROFILE}/appointments").status_code == 405


def test_booking_preserves_selection_error_precedence_at_closing(app):
    response = app.test_client().post(f"{PROFILE}/appointments", json={
        **BOOKING, "service_id": 999, "starts_at": f"{DAY}T18:00",
    })
    assert (response.status_code, response.json) == (400, {"error": "invalid_selection"})


@pytest.mark.parametrize("change", ["schedule", "terms"])
def test_booking_waits_for_committed_center_settings(center_app, monkeypatch, change):
    assert BOOKING["starts_at"] in available(center_app.test_client())
    begin_attempted = Event()
    real_connect = booking.connect

    def traced_connect(path):
        db = real_connect(path)
        db.set_trace_callback(lambda sql: begin_attempted.set() if sql == "BEGIN IMMEDIATE" else None)
        return db

    with ThreadPoolExecutor(max_workers=1) as pool:
        with closing(real_connect(center_app.config["DATABASE"])) as writer:
            writer.execute("BEGIN IMMEDIATE")
            if change == "schedule":
                writer.execute("UPDATE center_settings SET opens_at = '12:07', closes_at = '13:07' WHERE id = 1")
            else:
                writer.execute("UPDATE center_settings SET terms_text = 'Updated while waiting', terms_version = 2 WHERE id = 1")
            monkeypatch.setattr(booking, "connect", traced_connect)
            pending = pool.submit(center_app.test_client().post, f"{PROFILE}/appointments", json=BOOKING)
            assert begin_attempted.wait(3)
            assert not pending.done()
            writer.commit()
            response = pending.result(timeout=5)

    if change == "schedule":
        assert (response.status_code, response.json) == (400, {"error": "invalid_slot"})
    else:
        assert (response.status_code, response.json) == (409, {
            "error": "terms_changed", "terms_text": "Updated while waiting", "terms_version": 2,
        })
    with closing(real_connect(center_app.config["DATABASE"])) as db:
        assert db.execute("SELECT count(*) FROM appointments").fetchone()[0] == 0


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
