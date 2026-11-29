import importlib
import json
import os
from pathlib import Path
import subprocess
import sys

from flask import Flask
import pytest


ROOT = Path(__file__).resolve().parents[1]


def test_demo_help_is_side_effect_free(tmp_path):
    result = subprocess.run([sys.executable, str(ROOT / "demo.py"), "--help"],
                            cwd=tmp_path, capture_output=True, text=True)
    assert result.returncode == 0, result.stderr
    assert "--port" in result.stdout
    assert "local demo" in result.stdout
    assert list(tmp_path.iterdir()) == []


@pytest.fixture
def demo_environment(tmp_path, monkeypatch):
    demo = importlib.import_module("demo")
    monkeypatch.setattr(demo, "ROOT", tmp_path)
    monkeypatch.setattr(os, "environ", os.environ.copy())
    monkeypatch.setenv("ENCUADRADO_SECRET_KEY", "unrelated-session-key")
    monkeypatch.setenv("ENCUADRADO_PATIENT_RUT_KEY", "unrelated-rut-key")
    monkeypatch.setenv("ENCUADRADO_DEMO_PASSWORD", "unrelated-password")
    monkeypatch.setenv("ENCUADRADO_DATABASE", str(tmp_path / "existing.sqlite3"))
    monkeypatch.setenv("ENCUADRADO_SECURE_COOKIE", "1")
    existing = tmp_path / "existing.sqlite3"
    existing.write_bytes(b"Existing data must not change")
    monkeypatch.setattr(demo.shutil, "which", lambda name: "/tools/npm")
    calls, servers = [], []

    def build(command, **kwargs):
        calls.append((command, kwargs))
        dist = tmp_path / "frontend" / "dist"
        dist.mkdir(parents=True, exist_ok=True)
        (dist / "index.html").write_text("Demo frontend", encoding="utf-8")

    monkeypatch.setattr(demo.subprocess, "run", build)
    monkeypatch.setattr(Flask, "run", lambda app, **kwargs: servers.append((app, kwargs)))
    return demo, tmp_path, calls, servers


def test_demo_builds_starts_and_preserves_access_across_restarts(demo_environment, capsys):
    demo, root, builds, servers = demo_environment
    assert demo.main(["--port", "5051"]) == 0
    config_path = root / "instance" / "demo" / "config.json"
    settings = json.loads(config_path.read_text())
    snapshot = config_path.read_bytes()
    app, options = servers[0]
    assert options == {"host": "127.0.0.1", "port": 5051, "debug": False, "use_reloader": False}
    assert builds == [(["/tools/npm", "--prefix", str(root / "frontend"), "run", "build"], {"check": True, "cwd": root})]
    assert app.config["DATABASE"] == root / "instance" / "demo" / "booking.sqlite3"
    assert app.config["SECRET_KEY"] == settings["secret_key"] != "unrelated-session-key"
    assert app.config["PATIENT_RUT_KEY"] == settings["patient_rut_key"] != "unrelated-rut-key"
    assert not app.config["SESSION_COOKIE_SECURE"]
    assert (root / "existing.sqlite3").read_bytes() == b"Existing data must not change"
    if os.name == "posix":
        assert config_path.stat().st_mode & 0o777 == 0o600
    for email in ("admin@demo.test", "miembro@demo.test", "limitado@demo.test"):
        client = app.test_client()
        response = client.post("/api/session", json={"email": email, "password": settings["password"]})
        assert response.status_code == 200
    client = app.test_client()
    assert client.get("/").text == "Demo frontend"
    assert client.get("/api/public/centro-bienestar").status_code == 200
    assert client.post("/api/session", json={"email": "admin@demo.test", "password": settings["password"]}).status_code == 200
    center = client.get("/api/center-settings").json
    assert client.put("/api/center-settings", json={**center, "name": "Persistent demo"}).status_code == 200
    assert demo.main([]) == 0
    assert config_path.read_bytes() == snapshot
    restarted, _ = servers[1]
    assert restarted.test_client().get("/api/public/centro-bienestar").json["name"] == "Persistent demo"
    output = capsys.readouterr().out
    assert "http://127.0.0.1:5051" in output
    assert settings["password"] in output
    assert settings["secret_key"] not in output
    assert settings["patient_rut_key"] not in output


@pytest.mark.parametrize("failure", ["missing_npm", "failed_build"])
def test_demo_does_not_start_or_initialize_storage_when_build_is_unavailable(demo_environment, monkeypatch, failure, capsys):
    demo, root, _, servers = demo_environment
    if failure == "missing_npm":
        monkeypatch.setattr(demo.shutil, "which", lambda name: None)
    else:
        def fail(*args, **kwargs):
            raise subprocess.CalledProcessError(1, args[0])
        monkeypatch.setattr(demo.subprocess, "run", fail)
    assert demo.main([]) == 1
    assert servers == []
    assert not (root / "instance" / "demo").exists()
    assert "npm" in capsys.readouterr().err


@pytest.mark.parametrize("contents", [None, "{broken", '{"password": "short"}'])
def test_demo_never_replaces_missing_or_invalid_keys_for_existing_data(demo_environment, contents, capsys):
    demo, root, _, servers = demo_environment
    storage = root / "instance" / "demo"
    storage.mkdir(parents=True)
    database = storage / "booking.sqlite3"
    database.write_bytes(b"Existing demo data")
    config = storage / "config.json"
    if contents is not None:
        config.write_text(contents, encoding="utf-8")
    assert demo.main([]) == 1
    assert servers == []
    assert database.read_bytes() == b"Existing demo data"
    assert config.read_text() == contents if contents is not None else not config.exists()
    assert "config.json" in capsys.readouterr().err
