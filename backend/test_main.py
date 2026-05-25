import os

import pytest
from fastapi.testclient import TestClient

from database import db_conn, init_schema, get_connection
from main import app


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setenv("DB_PATH", str(tmp_path / "test.db"))
    with TestClient(app) as c:
        yield c


@pytest.fixture
def authed_client(client):
    client.post("/api/auth/login", json={"username": "user", "password": "password"})
    return client


# --- Health ---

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


# --- Auth ---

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


# --- Board ---

def test_get_board_unauthenticated(client):
    assert client.get("/api/board").status_code == 401


def test_get_board_has_five_default_columns(authed_client):
    data = authed_client.get("/api/board").json()
    assert len(data["columns"]) == 5
    titles = [c["title"] for c in data["columns"]]
    assert titles == ["Backlog", "Discovery", "In Progress", "Review", "Done"]


def test_get_board_columns_have_empty_cards(authed_client):
    data = authed_client.get("/api/board").json()
    for col in data["columns"]:
        assert col["cards"] == []


# --- Columns ---

def test_rename_column(authed_client):
    col_id = authed_client.get("/api/board").json()["columns"][0]["id"]
    assert authed_client.put(f"/api/board/columns/{col_id}", json={"title": "Todo"}).status_code == 200
    updated = authed_client.get("/api/board").json()
    assert updated["columns"][0]["title"] == "Todo"


def test_rename_column_not_found(authed_client):
    assert authed_client.put("/api/board/columns/99999", json={"title": "X"}).status_code == 404


def test_rename_column_unauthenticated(client):
    assert client.put("/api/board/columns/1", json={"title": "X"}).status_code == 401


# --- Cards: create ---

def test_create_card(authed_client):
    col_id = authed_client.get("/api/board").json()["columns"][0]["id"]
    res = authed_client.post("/api/board/cards", json={"column_id": col_id, "title": "Test card", "details": "d"})
    assert res.status_code == 201
    data = res.json()
    assert data["title"] == "Test card"
    assert "id" in data


def test_create_card_persists(authed_client):
    col_id = authed_client.get("/api/board").json()["columns"][0]["id"]
    authed_client.post("/api/board/cards", json={"column_id": col_id, "title": "Persisted", "details": ""})
    board = authed_client.get("/api/board").json()
    titles = [c["title"] for c in board["columns"][0]["cards"]]
    assert "Persisted" in titles


def test_create_card_positions_sequential(authed_client):
    col_id = authed_client.get("/api/board").json()["columns"][0]["id"]
    for t in ["A", "B", "C"]:
        authed_client.post("/api/board/cards", json={"column_id": col_id, "title": t, "details": ""})
    cards = authed_client.get("/api/board").json()["columns"][0]["cards"]
    assert [c["position"] for c in cards] == [0, 1, 2]


def test_create_card_invalid_column(authed_client):
    assert authed_client.post("/api/board/cards", json={"column_id": 99999, "title": "X", "details": ""}).status_code == 404


def test_create_card_unauthenticated(client):
    assert client.post("/api/board/cards", json={"column_id": 1, "title": "X", "details": ""}).status_code == 401


# --- Cards: update ---

def test_update_card(authed_client):
    col_id = authed_client.get("/api/board").json()["columns"][0]["id"]
    card = authed_client.post("/api/board/cards", json={"column_id": col_id, "title": "Old", "details": ""}).json()
    assert authed_client.put(f"/api/board/cards/{card['id']}", json={"title": "New", "details": "Updated"}).status_code == 200
    board = authed_client.get("/api/board").json()
    updated = next(c for c in board["columns"][0]["cards"] if c["id"] == card["id"])
    assert updated["title"] == "New"
    assert updated["details"] == "Updated"


def test_update_card_not_found(authed_client):
    assert authed_client.put("/api/board/cards/99999", json={"title": "X", "details": ""}).status_code == 404


def test_update_card_unauthenticated(client):
    assert client.put("/api/board/cards/1", json={"title": "X", "details": ""}).status_code == 401


# --- Cards: delete ---

def test_delete_card(authed_client):
    col_id = authed_client.get("/api/board").json()["columns"][0]["id"]
    card = authed_client.post("/api/board/cards", json={"column_id": col_id, "title": "To delete", "details": ""}).json()
    assert authed_client.delete(f"/api/board/cards/{card['id']}").status_code == 200
    board = authed_client.get("/api/board").json()
    ids = [c["id"] for c in board["columns"][0]["cards"]]
    assert card["id"] not in ids


def test_delete_card_renumbers_positions(authed_client):
    col_id = authed_client.get("/api/board").json()["columns"][0]["id"]
    c1 = authed_client.post("/api/board/cards", json={"column_id": col_id, "title": "First", "details": ""}).json()
    authed_client.post("/api/board/cards", json={"column_id": col_id, "title": "Second", "details": ""})
    authed_client.delete(f"/api/board/cards/{c1['id']}")
    cards = authed_client.get("/api/board").json()["columns"][0]["cards"]
    assert [c["position"] for c in cards] == list(range(len(cards)))


def test_delete_card_not_found(authed_client):
    assert authed_client.delete("/api/board/cards/99999").status_code == 404


def test_delete_card_unauthenticated(client):
    assert client.delete("/api/board/cards/1").status_code == 401


# --- Cards: move ---

def test_move_card_within_column(authed_client):
    col_id = authed_client.get("/api/board").json()["columns"][0]["id"]
    c1 = authed_client.post("/api/board/cards", json={"column_id": col_id, "title": "First", "details": ""}).json()
    c2 = authed_client.post("/api/board/cards", json={"column_id": col_id, "title": "Second", "details": ""}).json()
    assert authed_client.put(f"/api/board/cards/{c1['id']}/move", json={"column_id": col_id, "position": 1}).status_code == 200
    cards = sorted(authed_client.get("/api/board").json()["columns"][0]["cards"], key=lambda c: c["position"])
    assert cards[0]["id"] == c2["id"]
    assert cards[1]["id"] == c1["id"]


def test_move_card_between_columns(authed_client):
    cols = authed_client.get("/api/board").json()["columns"]
    src_id, tgt_id = cols[0]["id"], cols[1]["id"]
    card = authed_client.post("/api/board/cards", json={"column_id": src_id, "title": "Mover", "details": ""}).json()
    assert authed_client.put(f"/api/board/cards/{card['id']}/move", json={"column_id": tgt_id, "position": 0}).status_code == 200
    board = authed_client.get("/api/board").json()
    src_ids = [c["id"] for c in board["columns"][0]["cards"]]
    tgt_ids = [c["id"] for c in board["columns"][1]["cards"]]
    assert card["id"] not in src_ids
    assert card["id"] in tgt_ids


def test_move_card_not_found(authed_client):
    col_id = authed_client.get("/api/board").json()["columns"][0]["id"]
    assert authed_client.put("/api/board/cards/99999/move", json={"column_id": col_id, "position": 0}).status_code == 404


def test_move_card_invalid_column(authed_client):
    col_id = authed_client.get("/api/board").json()["columns"][0]["id"]
    card = authed_client.post("/api/board/cards", json={"column_id": col_id, "title": "X", "details": ""}).json()
    assert authed_client.put(f"/api/board/cards/{card['id']}/move", json={"column_id": 99999, "position": 0}).status_code == 404


def test_move_card_unauthenticated(client):
    assert client.put("/api/board/cards/1/move", json={"column_id": 1, "position": 0}).status_code == 401


def test_move_card_negative_position_rejected(authed_client):
    col_id = authed_client.get("/api/board").json()["columns"][0]["id"]
    card = authed_client.post("/api/board/cards", json={"column_id": col_id, "title": "X", "details": ""}).json()
    assert authed_client.put(f"/api/board/cards/{card['id']}/move", json={"column_id": col_id, "position": -1}).status_code == 422


# --- AI ping ---

@pytest.mark.skipif(not os.getenv("OPENROUTER_API_KEY"), reason="OPENROUTER_API_KEY not set")
def test_ai_ping(client):
    response = client.get("/api/ai/ping")
    assert response.status_code == 200
    assert "4" in response.text


# --- Chat ---

def test_chat_unauthenticated(client):
    assert client.post("/api/chat", json={"message": "hi", "history": []}).status_code == 401


def test_chat_invalid_op_not_marked_updated(authed_client, monkeypatch):
    import httpx as _httpx

    class _Resp:
        def raise_for_status(self): pass
        def json(self):
            return {"choices": [{"message": {"content": '{"reply": "done", "board_update": {"operations": [{"type": "move_card", "card_id": 99999, "column_id": 99999, "position": 0}]}}'}}]}

    monkeypatch.setenv("OPENROUTER_API_KEY", "test-key")
    monkeypatch.setattr(_httpx, "post", lambda *a, **kw: _Resp())

    data = authed_client.post("/api/chat", json={"message": "hi", "history": []}).json()
    assert data["board_updated"] is False


def test_chat_malformed_ai_response(authed_client, monkeypatch):
    import httpx as _httpx

    class _Resp:
        def raise_for_status(self): pass
        def json(self):
            return {"choices": [{"message": {"content": "not json {"}}]}

    monkeypatch.setenv("OPENROUTER_API_KEY", "test-key")
    monkeypatch.setattr(_httpx, "post", lambda *a, **kw: _Resp())

    data = authed_client.post("/api/chat", json={"message": "hi", "history": []}).json()
    assert "reply" in data
    assert data["board_updated"] is False


@pytest.mark.skipif(not os.getenv("OPENROUTER_API_KEY"), reason="OPENROUTER_API_KEY not set")
def test_chat_general_reply(authed_client):
    data = authed_client.post("/api/chat", json={"message": "Hello!", "history": []}).json()
    assert isinstance(data["reply"], str)
    assert len(data["reply"]) > 0
    assert "board_updated" in data


@pytest.mark.skipif(not os.getenv("OPENROUTER_API_KEY"), reason="OPENROUTER_API_KEY not set")
def test_chat_creates_card(authed_client):
    cols = authed_client.get("/api/board").json()["columns"]
    backlog = next(c for c in cols if c["title"] == "Backlog")
    data = authed_client.post("/api/chat", json={
        "message": f"Create a card titled 'Test Task' in column id {backlog['id']} (Backlog)",
        "history": [],
    }).json()
    assert data["board_updated"] is True
    titles = [
        c["title"]
        for col in authed_client.get("/api/board").json()["columns"]
        for c in col["cards"]
    ]
    assert "Test Task" in titles


@pytest.mark.skipif(not os.getenv("OPENROUTER_API_KEY"), reason="OPENROUTER_API_KEY not set")
def test_chat_moves_card(authed_client):
    cols = authed_client.get("/api/board").json()["columns"]
    src_id = cols[0]["id"]
    card = authed_client.post(
        "/api/board/cards", json={"column_id": src_id, "title": "Mover", "details": ""}
    ).json()
    done = next(c for c in cols if c["title"] == "Done")
    data = authed_client.post("/api/chat", json={
        "message": f"Move card id {card['id']} ('Mover') to column id {done['id']} (Done) at position 0",
        "history": [],
    }).json()
    assert data["board_updated"] is True
    done_cards = next(
        c["cards"]
        for c in authed_client.get("/api/board").json()["columns"]
        if c["title"] == "Done"
    )
    assert any(c["id"] == card["id"] for c in done_cards)
