import pytest

from backend import create_app


@pytest.fixture
def client(tmp_path):
    app = create_app({"TESTING": True, "DATABASE": tmp_path / "smoke.sqlite3"})
    return app.test_client()


def test_health_returns_json(client):
    response = client.get("/api/health")

    assert response.status_code == 200
    assert response.is_json
    assert response.get_json() == {"status": "ok"}


def test_frontend_build_is_served_alongside_api(client, tmp_path):
    client.application.config["FRONTEND_DIST"] = tmp_path
    assets = tmp_path / "assets"
    assets.mkdir()
    html = '<script type="module" src="/assets/index.js"></script>'
    javascript = 'console.log("H0");'
    (tmp_path / "index.html").write_text(html, encoding="utf-8")
    (assets / "index.js").write_text(javascript, encoding="utf-8")

    index = client.get("/")
    assert index.status_code == 200
    assert index.mimetype == "text/html"
    assert index.get_data(as_text=True) == html
    assert client.get("/centros/centro-bienestar").get_data(as_text=True) == html
    assert client.get("/iniciar-sesion").get_data(as_text=True) == html
    assert client.get("/agenda").get_data(as_text=True) == html
    booking_page = client.get("/agendar")
    assert booking_page.status_code == 200
    assert booking_page.mimetype == "text/html"
    assert booking_page.get_data(as_text=True) == html

    asset = client.get("/assets/index.js")
    assert asset.status_code == 200
    assert asset.get_data(as_text=True) == javascript

    assert client.get("/api/health").get_json() == {"status": "ok"}
    assert client.get("/api/missing").status_code == 404
    assert client.get("/assets/missing.js").status_code == 404


def test_database_failure_does_not_take_down_health_or_frontend(tmp_path):
    blocked = tmp_path / "not-a-directory"
    blocked.touch()
    (tmp_path / "index.html").write_text("Booking frontend", encoding="utf-8")
    client = create_app({
        "TESTING": True, "DATABASE": blocked / "booking.sqlite3", "FRONTEND_DIST": tmp_path,
    }).test_client()

    assert client.get("/api/health").json == {"status": "ok"}
    assert client.get("/").get_data(as_text=True) == "Booking frontend"
    response = client.get("/api/public/centro-bienestar")
    assert (response.status_code, response.json) == (503, {"error": "booking_unavailable"})


def test_default_factory_uses_database_path_from_environment(tmp_path, monkeypatch):
    database = tmp_path / "storage" / "booking.sqlite3"
    monkeypatch.setenv("ENCUADRADO_DATABASE", str(database))
    client = create_app().test_client()
    assert database.is_file()
    assert client.get("/api/public/centro-bienestar").status_code == 200
