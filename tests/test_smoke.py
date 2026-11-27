import pytest

from backend import create_app


@pytest.fixture
def client():
    app = create_app()
    app.config["TESTING"] = True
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

    asset = client.get("/assets/index.js")
    assert asset.status_code == 200
    assert asset.get_data(as_text=True) == javascript

    assert client.get("/api/health").get_json() == {"status": "ok"}
    assert client.get("/api/missing").status_code == 404
    assert client.get("/assets/missing.js").status_code == 404
