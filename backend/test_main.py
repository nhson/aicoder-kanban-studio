import pytest
from fastapi.testclient import TestClient
from main import app


@pytest.fixture
def client():
    return TestClient(app)


@pytest.fixture
def authed_client():
    c = TestClient(app)
    c.post("/api/auth/login", json={"username": "user", "password": "password"})
    return c


def test_health(client):
    response = client.get("/api/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_api_takes_precedence_over_static(client):
    response = client.get("/api/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_root_serves_kanban(client):
    response = client.get("/")
    if response.status_code == 404:
        pytest.skip("static dir not present - run inside container after build")
    assert response.status_code == 200
    assert "text/html" in response.headers["content-type"]
    assert "html" in response.text.lower()


def test_login_valid(client):
    response = client.post(
        "/api/auth/login", json={"username": "user", "password": "password"}
    )
    assert response.status_code == 200
    assert response.json() == {"ok": True}
    assert "session" in client.cookies


def test_login_invalid_password(client):
    response = client.post(
        "/api/auth/login", json={"username": "user", "password": "wrong"}
    )
    assert response.status_code == 401


def test_login_invalid_username(client):
    response = client.post(
        "/api/auth/login", json={"username": "admin", "password": "password"}
    )
    assert response.status_code == 401


def test_logout(authed_client):
    response = authed_client.post("/api/auth/logout")
    assert response.status_code == 200
    assert response.json() == {"ok": True}


def test_me_authenticated(authed_client):
    response = authed_client.get("/api/auth/me")
    assert response.status_code == 200
    assert response.json() == {"username": "user"}


def test_me_unauthenticated(client):
    response = client.get("/api/auth/me")
    assert response.status_code == 401


def test_me_after_logout(authed_client):
    authed_client.post("/api/auth/logout")
    response = authed_client.get("/api/auth/me")
    assert response.status_code == 401
