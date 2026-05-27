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
    data = response.json()
    assert data["username"] == "user"
    assert "display_name" in data


# --- Profile ---

def test_update_display_name(authed_client):
    r = authed_client.patch("/api/auth/profile", json={"display_name": "Alice"})
    assert r.status_code == 200
    assert r.json()["display_name"] == "Alice"


def test_display_name_persists_in_me(authed_client):
    authed_client.patch("/api/auth/profile", json={"display_name": "Bob"})
    r = authed_client.get("/api/auth/me")
    assert r.json()["display_name"] == "Bob"


def test_clear_display_name(authed_client):
    authed_client.patch("/api/auth/profile", json={"display_name": "Alice"})
    r = authed_client.patch("/api/auth/profile", json={"display_name": ""})
    assert r.status_code == 200


def test_change_password_success(client):
    client.post("/api/auth/register", json={"username": "pwuser", "password": "pass123"})
    r = client.patch(
        "/api/auth/profile",
        json={"current_password": "pass123", "new_password": "newpass123"},
    )
    assert r.status_code == 200
    login = client.post("/api/auth/login", json={"username": "pwuser", "password": "newpass123"})
    assert login.status_code == 200


def test_change_password_wrong_current(client):
    client.post("/api/auth/register", json={"username": "pwuser2", "password": "pass123"})
    r = client.patch(
        "/api/auth/profile",
        json={"current_password": "wrongpass", "new_password": "newpass123"},
    )
    assert r.status_code == 401


def test_change_password_too_short(client):
    client.post("/api/auth/register", json={"username": "pwuser3", "password": "pass123"})
    r = client.patch(
        "/api/auth/profile",
        json={"current_password": "pass123", "new_password": "hi"},
    )
    assert r.status_code == 422


def test_change_password_missing_current(client):
    client.post("/api/auth/register", json={"username": "pwuser4", "password": "pass123"})
    r = client.patch("/api/auth/profile", json={"new_password": "newpass123"})
    assert r.status_code == 422


def test_profile_requires_auth(client):
    r = client.patch("/api/auth/profile", json={"display_name": "Alice"})
    assert r.status_code == 401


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


# --- Auth: Registration ---

def test_register_creates_user(client):
    res = client.post("/api/auth/register", json={"username": "newuser", "password": "secure123"})
    assert res.status_code == 201
    assert res.json() == {"ok": True}
    assert "session" in client.cookies


def test_register_auto_logs_in(client):
    client.post("/api/auth/register", json={"username": "newuser", "password": "secure123"})
    me = client.get("/api/auth/me")
    assert me.status_code == 200
    assert me.json()["username"] == "newuser"


def test_register_duplicate_username(client):
    client.post("/api/auth/register", json={"username": "alice", "password": "pass123"})
    res = client.post("/api/auth/register", json={"username": "alice", "password": "pass456"})
    assert res.status_code == 409


def test_register_short_username(client):
    res = client.post("/api/auth/register", json={"username": "a", "password": "pass123"})
    assert res.status_code == 422


def test_register_short_password(client):
    res = client.post("/api/auth/register", json={"username": "newuser", "password": "abc"})
    assert res.status_code == 422


def test_registered_user_can_login(client):
    client.post("/api/auth/register", json={"username": "bob", "password": "mypassword"})
    client.post("/api/auth/logout")
    res = client.post("/api/auth/login", json={"username": "bob", "password": "mypassword"})
    assert res.status_code == 200


def test_registered_user_wrong_password(client):
    client.post("/api/auth/register", json={"username": "charlie", "password": "mypassword"})
    client.post("/api/auth/logout")
    res = client.post("/api/auth/login", json={"username": "charlie", "password": "wrong"})
    assert res.status_code == 401


def test_registered_user_gets_default_board(client):
    client.post("/api/auth/register", json={"username": "dave", "password": "dave1234"})
    data = client.get("/api/board").json()
    assert len(data["columns"]) == 5


# --- Boards: Multi-board ---

def test_list_boards_returns_default(client):
    client.post("/api/auth/register", json={"username": "eve", "password": "eve12345"})
    res = client.get("/api/boards")
    assert res.status_code == 200
    boards = res.json()
    assert len(boards) == 1
    assert boards[0]["name"] == "My Board"


def test_create_board(client):
    client.post("/api/auth/register", json={"username": "frank", "password": "frank123"})
    res = client.post("/api/boards", json={"name": "Sprint 1"})
    assert res.status_code == 201
    assert res.json()["name"] == "Sprint 1"


def test_list_boards_after_create(client):
    client.post("/api/auth/register", json={"username": "grace", "password": "grace123"})
    client.post("/api/boards", json={"name": "Board Two"})
    boards = client.get("/api/boards").json()
    assert len(boards) == 2
    names = [b["name"] for b in boards]
    assert "My Board" in names
    assert "Board Two" in names


def test_create_board_empty_name(client):
    client.post("/api/auth/register", json={"username": "hank", "password": "hank1234"})
    res = client.post("/api/boards", json={"name": "   "})
    assert res.status_code == 422


def test_rename_board(client):
    client.post("/api/auth/register", json={"username": "iris", "password": "iris12345"})
    board_id = client.get("/api/boards").json()[0]["id"]
    res = client.put(f"/api/boards/{board_id}", json={"name": "Renamed"})
    assert res.status_code == 200
    boards = client.get("/api/boards").json()
    assert boards[0]["name"] == "Renamed"


def test_delete_board(client):
    client.post("/api/auth/register", json={"username": "jack", "password": "jack1234"})
    client.post("/api/boards", json={"name": "Extra"})
    boards = client.get("/api/boards").json()
    extra = next(b for b in boards if b["name"] == "Extra")
    res = client.delete(f"/api/boards/{extra['id']}")
    assert res.status_code == 200
    remaining = client.get("/api/boards").json()
    assert len(remaining) == 1


def test_cannot_delete_only_board(client):
    client.post("/api/auth/register", json={"username": "kate", "password": "kate1234"})
    board_id = client.get("/api/boards").json()[0]["id"]
    res = client.delete(f"/api/boards/{board_id}")
    assert res.status_code == 400


def test_get_board_by_id(client):
    client.post("/api/auth/register", json={"username": "leo", "password": "leo12345"})
    client.post("/api/boards", json={"name": "Second Board"})
    boards = client.get("/api/boards").json()
    second = next(b for b in boards if b["name"] == "Second Board")
    res = client.get(f"/api/board?board_id={second['id']}")
    assert res.status_code == 200
    assert len(res.json()["columns"]) == 5


def test_cards_in_second_board_isolated(client):
    client.post("/api/auth/register", json={"username": "mia", "password": "mia12345"})
    boards_before = client.get("/api/boards").json()
    board1_id = boards_before[0]["id"]
    client.post("/api/boards", json={"name": "Board 2"})
    boards_after = client.get("/api/boards").json()
    board2 = next(b for b in boards_after if b["name"] == "Board 2")
    col1 = client.get(f"/api/board?board_id={board1_id}").json()["columns"][0]["id"]
    col2 = client.get(f"/api/board?board_id={board2['id']}").json()["columns"][0]["id"]
    client.post("/api/board/cards", json={"column_id": col1, "title": "Board1 Card", "details": ""})
    board2_data = client.get(f"/api/board?board_id={board2['id']}").json()
    all_titles = [c["title"] for col in board2_data["columns"] for c in col["cards"]]
    assert "Board1 Card" not in all_titles


def test_boards_unauthenticated(client):
    assert client.get("/api/boards").status_code == 401
    assert client.post("/api/boards", json={"name": "X"}).status_code == 401


def test_board_card_count(client):
    client.post("/api/auth/register", json={"username": "nina", "password": "nina1234"})
    col_id = client.get("/api/board").json()["columns"][0]["id"]
    client.post("/api/board/cards", json={"column_id": col_id, "title": "T1", "details": ""})
    client.post("/api/board/cards", json={"column_id": col_id, "title": "T2", "details": ""})
    boards = client.get("/api/boards").json()
    assert boards[0]["card_count"] == 2


# --- Card agile fields ---

def test_create_card_with_priority(authed_client):
    col_id = authed_client.get("/api/board").json()["columns"][0]["id"]
    res = authed_client.post("/api/board/cards", json={
        "column_id": col_id, "title": "Urgent task", "details": "",
        "priority": "urgent", "due_date": "2026-06-01", "story_points": 5
    })
    assert res.status_code == 201
    data = res.json()
    assert data["priority"] == "urgent"
    assert data["due_date"] == "2026-06-01"
    assert data["story_points"] == 5


def test_create_card_invalid_priority(authed_client):
    col_id = authed_client.get("/api/board").json()["columns"][0]["id"]
    res = authed_client.post("/api/board/cards", json={
        "column_id": col_id, "title": "Bad priority", "details": "", "priority": "critical"
    })
    assert res.status_code == 422


def test_card_fields_persist(authed_client):
    col_id = authed_client.get("/api/board").json()["columns"][0]["id"]
    authed_client.post("/api/board/cards", json={
        "column_id": col_id, "title": "Feature", "details": "desc",
        "priority": "high", "due_date": "2026-07-15", "story_points": 8
    })
    card = authed_client.get("/api/board").json()["columns"][0]["cards"][0]
    assert card["priority"] == "high"
    assert card["due_date"] == "2026-07-15"
    assert card["story_points"] == 8


def test_update_card_with_priority(authed_client):
    col_id = authed_client.get("/api/board").json()["columns"][0]["id"]
    card = authed_client.post("/api/board/cards", json={"column_id": col_id, "title": "T", "details": ""}).json()
    res = authed_client.put(f"/api/board/cards/{card['id']}", json={
        "title": "T", "details": "", "priority": "medium", "due_date": "2026-08-01", "story_points": 3
    })
    assert res.status_code == 200
    updated = next(
        c for col in authed_client.get("/api/board").json()["columns"]
        for c in col["cards"] if c["id"] == card["id"]
    )
    assert updated["priority"] == "medium"
    assert updated["story_points"] == 3


def test_default_card_priority_is_none(authed_client):
    col_id = authed_client.get("/api/board").json()["columns"][0]["id"]
    authed_client.post("/api/board/cards", json={"column_id": col_id, "title": "Plain", "details": ""})
    card = authed_client.get("/api/board").json()["columns"][0]["cards"][0]
    assert card["priority"] == "none"
    assert card["due_date"] is None
    assert card["story_points"] is None


# --- Column management ---

def test_create_column(authed_client):
    board = authed_client.get("/api/board").json()
    board_id = board["columns"][0]["id"]  # just need auth
    res = authed_client.post("/api/board/columns?board_id=", json={"title": "QA"})
    # board_id param is optional; no board_id param → uses first board
    res2 = authed_client.post("/api/board/columns", json={"title": "QA"})
    assert res2.status_code == 201
    assert res2.json()["title"] == "QA"


def test_create_column_appears_in_board(authed_client):
    authed_client.post("/api/board/columns", json={"title": "Staging"})
    cols = authed_client.get("/api/board").json()["columns"]
    titles = [c["title"] for c in cols]
    assert "Staging" in titles


def test_delete_column(authed_client):
    authed_client.post("/api/board/columns", json={"title": "To Delete"})
    cols = authed_client.get("/api/board").json()["columns"]
    target = next(c for c in cols if c["title"] == "To Delete")
    res = authed_client.delete(f"/api/board/columns/{target['id']}")
    assert res.status_code == 200
    remaining = [c["title"] for c in authed_client.get("/api/board").json()["columns"]]
    assert "To Delete" not in remaining


def test_cannot_delete_only_column(authed_client):
    # Get all columns and delete until 1 remains
    cols = authed_client.get("/api/board").json()["columns"]
    for col in cols[1:]:
        authed_client.delete(f"/api/board/columns/{col['id']}")
    last_col = authed_client.get("/api/board").json()["columns"][0]
    res = authed_client.delete(f"/api/board/columns/{last_col['id']}")
    assert res.status_code == 400


def test_delete_column_removes_its_cards(authed_client):
    authed_client.post("/api/board/columns", json={"title": "Temp"})
    cols = authed_client.get("/api/board").json()["columns"]
    temp = next(c for c in cols if c["title"] == "Temp")
    authed_client.post("/api/board/cards", json={"column_id": temp["id"], "title": "Card in temp", "details": ""})
    authed_client.delete(f"/api/board/columns/{temp['id']}")
    all_cards = [c for col in authed_client.get("/api/board").json()["columns"] for c in col["cards"]]
    assert not any(c["title"] == "Card in temp" for c in all_cards)


# --- Labels ---

def test_list_labels_empty(authed_client):
    labels = authed_client.get("/api/labels").json()
    assert labels == []


def test_create_label(authed_client):
    res = authed_client.post("/api/labels", json={"name": "Bug", "color": "#ef4444"})
    assert res.status_code == 201
    data = res.json()
    assert data["name"] == "Bug"
    assert data["color"] == "#ef4444"
    assert "id" in data


def test_list_labels_after_create(authed_client):
    authed_client.post("/api/labels", json={"name": "Feature", "color": "#3b82f6"})
    authed_client.post("/api/labels", json={"name": "Bug", "color": "#ef4444"})
    labels = authed_client.get("/api/labels").json()
    assert len(labels) == 2
    names = [l["name"] for l in labels]
    assert "Feature" in names and "Bug" in names


def test_create_label_empty_name(authed_client):
    res = authed_client.post("/api/labels", json={"name": "", "color": "#ef4444"})
    assert res.status_code == 422


def test_update_label(authed_client):
    label_id = authed_client.post("/api/labels", json={"name": "Old", "color": "#aaa"}).json()["id"]
    res = authed_client.put(f"/api/labels/{label_id}", json={"name": "New", "color": "#bbb"})
    assert res.status_code == 200
    updated = authed_client.get("/api/labels").json()[0]
    assert updated["name"] == "New"


def test_delete_label(authed_client):
    label_id = authed_client.post("/api/labels", json={"name": "TempLabel", "color": "#ccc"}).json()["id"]
    res = authed_client.delete(f"/api/labels/{label_id}")
    assert res.status_code == 200
    labels = authed_client.get("/api/labels").json()
    assert not any(l["id"] == label_id for l in labels)


def test_assign_label_to_card(authed_client):
    col_id = authed_client.get("/api/board").json()["columns"][0]["id"]
    card = authed_client.post("/api/board/cards", json={"column_id": col_id, "title": "T", "details": ""}).json()
    label_id = authed_client.post("/api/labels", json={"name": "Bug", "color": "#ef4444"}).json()["id"]
    res = authed_client.post(f"/api/labels/cards/{card['id']}/assign", json={"label_id": label_id})
    assert res.status_code == 200


def test_card_labels_appear_in_board(authed_client):
    col_id = authed_client.get("/api/board").json()["columns"][0]["id"]
    card = authed_client.post("/api/board/cards", json={"column_id": col_id, "title": "T", "details": ""}).json()
    label_id = authed_client.post("/api/labels", json={"name": "Feature", "color": "#3b82f6"}).json()["id"]
    authed_client.post(f"/api/labels/cards/{card['id']}/assign", json={"label_id": label_id})
    board_card = authed_client.get("/api/board").json()["columns"][0]["cards"][0]
    assert any(l["name"] == "Feature" for l in board_card["labels"])


def test_board_response_includes_labels_list(authed_client):
    authed_client.post("/api/labels", json={"name": "Backend", "color": "#06b6d4"})
    board = authed_client.get("/api/board").json()
    assert "labels" in board
    assert any(l["name"] == "Backend" for l in board["labels"])


def test_unassign_label_from_card(authed_client):
    col_id = authed_client.get("/api/board").json()["columns"][0]["id"]
    card = authed_client.post("/api/board/cards", json={"column_id": col_id, "title": "T", "details": ""}).json()
    label_id = authed_client.post("/api/labels", json={"name": "Bug", "color": "#ef4444"}).json()["id"]
    authed_client.post(f"/api/labels/cards/{card['id']}/assign", json={"label_id": label_id})
    authed_client.delete(f"/api/labels/cards/{card['id']}/assign/{label_id}")
    board_card = authed_client.get("/api/board").json()["columns"][0]["cards"][0]
    assert board_card["labels"] == []


def test_label_deleted_removes_from_cards(authed_client):
    col_id = authed_client.get("/api/board").json()["columns"][0]["id"]
    card = authed_client.post("/api/board/cards", json={"column_id": col_id, "title": "T", "details": ""}).json()
    label_id = authed_client.post("/api/labels", json={"name": "Temp", "color": "#999"}).json()["id"]
    authed_client.post(f"/api/labels/cards/{card['id']}/assign", json={"label_id": label_id})
    authed_client.delete(f"/api/labels/{label_id}")
    board_card = authed_client.get("/api/board").json()["columns"][0]["cards"][0]
    assert board_card["labels"] == []


def test_labels_isolated_per_board(authed_client):
    authed_client.post("/api/labels", json={"name": "Board1Label", "color": "#111"})
    authed_client.post("/api/boards", json={"name": "Board2"})
    boards = authed_client.get("/api/boards").json()
    board2 = next(b for b in boards if b["name"] == "Board2")
    labels2 = authed_client.get(f"/api/labels?board_id={board2['id']}").json()
    assert not any(l["name"] == "Board1Label" for l in labels2)


# --- Checklist ---

def _make_card(authed_client) -> dict:
    col_id = authed_client.get("/api/board").json()["columns"][0]["id"]
    return authed_client.post("/api/board/cards", json={"column_id": col_id, "title": "Card", "details": ""}).json()


def test_checklist_empty_by_default(authed_client):
    card = _make_card(authed_client)
    res = authed_client.get(f"/api/board/cards/{card['id']}/checklist")
    assert res.status_code == 200
    assert res.json() == []


def test_create_checklist_item(authed_client):
    card = _make_card(authed_client)
    res = authed_client.post(f"/api/board/cards/{card['id']}/checklist", json={"text": "Write tests"})
    assert res.status_code == 201
    data = res.json()
    assert data["text"] == "Write tests"
    assert data["done"] is False
    assert "id" in data


def test_list_checklist_items(authed_client):
    card = _make_card(authed_client)
    authed_client.post(f"/api/board/cards/{card['id']}/checklist", json={"text": "Item 1"})
    authed_client.post(f"/api/board/cards/{card['id']}/checklist", json={"text": "Item 2"})
    items = authed_client.get(f"/api/board/cards/{card['id']}/checklist").json()
    assert len(items) == 2
    assert items[0]["text"] == "Item 1"
    assert items[1]["text"] == "Item 2"


def test_toggle_checklist_item(authed_client):
    card = _make_card(authed_client)
    item = authed_client.post(f"/api/board/cards/{card['id']}/checklist", json={"text": "Do this"}).json()
    assert item["done"] is False
    updated = authed_client.put(
        f"/api/board/cards/{card['id']}/checklist/{item['id']}",
        json={"done": True}
    ).json()
    assert updated["done"] is True
    assert updated["text"] == "Do this"


def test_update_checklist_item_text(authed_client):
    card = _make_card(authed_client)
    item = authed_client.post(f"/api/board/cards/{card['id']}/checklist", json={"text": "Old text"}).json()
    updated = authed_client.put(
        f"/api/board/cards/{card['id']}/checklist/{item['id']}",
        json={"text": "New text"}
    ).json()
    assert updated["text"] == "New text"


def test_delete_checklist_item(authed_client):
    card = _make_card(authed_client)
    item = authed_client.post(f"/api/board/cards/{card['id']}/checklist", json={"text": "Remove me"}).json()
    res = authed_client.delete(f"/api/board/cards/{card['id']}/checklist/{item['id']}")
    assert res.status_code == 200
    items = authed_client.get(f"/api/board/cards/{card['id']}/checklist").json()
    assert len(items) == 0


def test_checklist_appears_in_board_response(authed_client):
    card = _make_card(authed_client)
    authed_client.post(f"/api/board/cards/{card['id']}/checklist", json={"text": "Board item"})
    board = authed_client.get("/api/board").json()
    board_card = board["columns"][0]["cards"][0]
    assert len(board_card["checklist"]) == 1
    assert board_card["checklist"][0]["text"] == "Board item"
    assert board_card["checklist"][0]["done"] is False


def test_checklist_item_empty_text_rejected(authed_client):
    card = _make_card(authed_client)
    res = authed_client.post(f"/api/board/cards/{card['id']}/checklist", json={"text": "  "})
    assert res.status_code == 422


def test_checklist_item_not_found(authed_client):
    card = _make_card(authed_client)
    res = authed_client.delete(f"/api/board/cards/{card['id']}/checklist/9999")
    assert res.status_code == 404


def test_checklist_requires_auth(client):
    res = client.get("/api/board/cards/1/checklist")
    assert res.status_code == 401


def test_checklist_cascades_on_card_delete(authed_client):
    card = _make_card(authed_client)
    item = authed_client.post(f"/api/board/cards/{card['id']}/checklist", json={"text": "Ephemeral"}).json()
    authed_client.delete(f"/api/board/cards/{card['id']}")
    # Card is gone; re-fetching checklist should 404 (card not found via auth check)
    res = authed_client.get(f"/api/board/cards/{card['id']}/checklist")
    assert res.status_code == 404
    assert item["id"] is not None  # confirm item was created


# --- Comments ---

def test_comments_empty_by_default(authed_client):
    card = _make_card(authed_client)
    res = authed_client.get(f"/api/board/cards/{card['id']}/comments")
    assert res.status_code == 200
    assert res.json() == []


def test_create_comment(authed_client):
    card = _make_card(authed_client)
    res = authed_client.post(f"/api/board/cards/{card['id']}/comments", json={"text": "Looks good!"})
    assert res.status_code == 201
    data = res.json()
    assert data["text"] == "Looks good!"
    assert data["author"] == "user"
    assert "id" in data
    assert "created_at" in data


def test_list_comments(authed_client):
    card = _make_card(authed_client)
    authed_client.post(f"/api/board/cards/{card['id']}/comments", json={"text": "First"})
    authed_client.post(f"/api/board/cards/{card['id']}/comments", json={"text": "Second"})
    comments = authed_client.get(f"/api/board/cards/{card['id']}/comments").json()
    assert len(comments) == 2
    assert comments[0]["text"] == "First"
    assert comments[1]["text"] == "Second"


def test_delete_own_comment(authed_client):
    card = _make_card(authed_client)
    comment = authed_client.post(f"/api/board/cards/{card['id']}/comments", json={"text": "Remove me"}).json()
    res = authed_client.delete(f"/api/board/cards/{card['id']}/comments/{comment['id']}")
    assert res.status_code == 200
    comments = authed_client.get(f"/api/board/cards/{card['id']}/comments").json()
    assert len(comments) == 0


def test_comment_empty_text_rejected(authed_client):
    card = _make_card(authed_client)
    res = authed_client.post(f"/api/board/cards/{card['id']}/comments", json={"text": "  "})
    assert res.status_code == 422


def test_comment_not_found(authed_client):
    card = _make_card(authed_client)
    res = authed_client.delete(f"/api/board/cards/{card['id']}/comments/9999")
    assert res.status_code == 404


def test_comments_require_auth(client):
    res = client.get("/api/board/cards/1/comments")
    assert res.status_code == 401


def test_comments_cascade_on_card_delete(authed_client):
    card = _make_card(authed_client)
    authed_client.post(f"/api/board/cards/{card['id']}/comments", json={"text": "Will be gone"})
    authed_client.delete(f"/api/board/cards/{card['id']}")
    res = authed_client.get(f"/api/board/cards/{card['id']}/comments")
    assert res.status_code == 404


# --- Assignee ---

def test_create_card_with_assignee(authed_client):
    col_id = authed_client.get("/api/board").json()["columns"][0]["id"]
    card = authed_client.post("/api/board/cards", json={
        "column_id": col_id, "title": "Task", "details": "", "assignee": "alice"
    }).json()
    assert card["assignee"] == "alice"


def test_assignee_persists_in_board(authed_client):
    col_id = authed_client.get("/api/board").json()["columns"][0]["id"]
    authed_client.post("/api/board/cards", json={"column_id": col_id, "title": "T", "details": "", "assignee": "bob"})
    board_card = authed_client.get("/api/board").json()["columns"][0]["cards"][0]
    assert board_card["assignee"] == "bob"


def test_update_card_assignee(authed_client):
    col_id = authed_client.get("/api/board").json()["columns"][0]["id"]
    card = authed_client.post("/api/board/cards", json={"column_id": col_id, "title": "T", "details": ""}).json()
    authed_client.put(f"/api/board/cards/{card['id']}", json={
        "title": "T", "details": "", "priority": "none", "assignee": "carol"
    })
    board_card = authed_client.get("/api/board").json()["columns"][0]["cards"][0]
    assert board_card["assignee"] == "carol"


def test_assignee_defaults_to_none(authed_client):
    col_id = authed_client.get("/api/board").json()["columns"][0]["id"]
    card = authed_client.post("/api/board/cards", json={"column_id": col_id, "title": "T", "details": ""}).json()
    board_card = authed_client.get("/api/board").json()["columns"][0]["cards"][0]
    assert board_card["assignee"] is None
    assert card.get("assignee") is None


# --- WIP Limits ---

def test_set_wip_limit(authed_client):
    col_id = authed_client.get("/api/board").json()["columns"][0]["id"]
    res = authed_client.put(f"/api/board/columns/{col_id}/wip_limit", json={"wip_limit": 3})
    assert res.status_code == 200
    col = authed_client.get("/api/board").json()["columns"][0]
    assert col["wip_limit"] == 3


def test_clear_wip_limit(authed_client):
    col_id = authed_client.get("/api/board").json()["columns"][0]["id"]
    authed_client.put(f"/api/board/columns/{col_id}/wip_limit", json={"wip_limit": 5})
    authed_client.put(f"/api/board/columns/{col_id}/wip_limit", json={"wip_limit": None})
    col = authed_client.get("/api/board").json()["columns"][0]
    assert col["wip_limit"] is None


def test_wip_limit_defaults_to_none(authed_client):
    col = authed_client.get("/api/board").json()["columns"][0]
    assert col["wip_limit"] is None


def test_wip_limit_requires_auth(client):
    res = client.put("/api/board/columns/1/wip_limit", json={"wip_limit": 3})
    assert res.status_code == 401


# --- Sprints ---

def test_list_sprints_empty(authed_client):
    res = authed_client.get("/api/sprints")
    assert res.status_code == 200
    assert res.json() == []


def test_create_sprint(authed_client):
    res = authed_client.post("/api/sprints", json={"name": "Sprint 1", "goal": "Ship MVP"})
    assert res.status_code == 201
    data = res.json()
    assert data["name"] == "Sprint 1"
    assert data["goal"] == "Ship MVP"
    assert data["status"] == "planned"
    assert data["total_cards"] == 0


def test_create_sprint_empty_name_rejected(authed_client):
    res = authed_client.post("/api/sprints", json={"name": "  "})
    assert res.status_code == 422


def test_list_sprints_after_create(authed_client):
    authed_client.post("/api/sprints", json={"name": "Sprint 1"})
    authed_client.post("/api/sprints", json={"name": "Sprint 2"})
    sprints = authed_client.get("/api/sprints").json()
    assert len(sprints) == 2
    assert sprints[0]["name"] == "Sprint 1"
    assert sprints[1]["name"] == "Sprint 2"


def test_update_sprint_status(authed_client):
    sprint = authed_client.post("/api/sprints", json={"name": "Sprint 1"}).json()
    updated = authed_client.put(f"/api/sprints/{sprint['id']}", json={"status": "active"}).json()
    assert updated["status"] == "active"


def test_update_sprint_invalid_status(authed_client):
    sprint = authed_client.post("/api/sprints", json={"name": "Sprint 1"}).json()
    res = authed_client.put(f"/api/sprints/{sprint['id']}", json={"status": "bogus"})
    assert res.status_code == 422


def test_delete_sprint(authed_client):
    sprint = authed_client.post("/api/sprints", json={"name": "Sprint 1"}).json()
    res = authed_client.delete(f"/api/sprints/{sprint['id']}")
    assert res.status_code == 200
    assert authed_client.get("/api/sprints").json() == []


def test_assign_card_to_sprint(authed_client):
    col_id = authed_client.get("/api/board").json()["columns"][0]["id"]
    card = authed_client.post("/api/board/cards", json={"column_id": col_id, "title": "T", "details": ""}).json()
    sprint = authed_client.post("/api/sprints", json={"name": "Sprint 1"}).json()
    res = authed_client.post(f"/api/sprints/cards/{card['id']}/assign", json={"sprint_id": sprint["id"]})
    assert res.status_code == 200
    board_card = authed_client.get("/api/board").json()["columns"][0]["cards"][0]
    assert board_card["sprint_id"] == sprint["id"]


def test_sprint_stats_reflect_cards(authed_client):
    col_id = authed_client.get("/api/board").json()["columns"][0]["id"]
    card = authed_client.post("/api/board/cards", json={
        "column_id": col_id, "title": "T", "details": "", "story_points": 5
    }).json()
    sprint = authed_client.post("/api/sprints", json={"name": "Sprint 1"}).json()
    authed_client.post(f"/api/sprints/cards/{card['id']}/assign", json={"sprint_id": sprint["id"]})
    sprints = authed_client.get("/api/sprints").json()
    s = next(s for s in sprints if s["id"] == sprint["id"])
    assert s["total_cards"] == 1
    assert s["total_points"] == 5


def test_unassign_card_from_sprint(authed_client):
    col_id = authed_client.get("/api/board").json()["columns"][0]["id"]
    card = authed_client.post("/api/board/cards", json={"column_id": col_id, "title": "T", "details": ""}).json()
    sprint = authed_client.post("/api/sprints", json={"name": "Sprint 1"}).json()
    authed_client.post(f"/api/sprints/cards/{card['id']}/assign", json={"sprint_id": sprint["id"]})
    authed_client.post(f"/api/sprints/cards/{card['id']}/assign", json={"sprint_id": None})
    board_card = authed_client.get("/api/board").json()["columns"][0]["cards"][0]
    assert board_card["sprint_id"] is None


def test_delete_sprint_clears_card_sprint_id(authed_client):
    col_id = authed_client.get("/api/board").json()["columns"][0]["id"]
    card = authed_client.post("/api/board/cards", json={"column_id": col_id, "title": "T", "details": ""}).json()
    sprint = authed_client.post("/api/sprints", json={"name": "Sprint 1"}).json()
    authed_client.post(f"/api/sprints/cards/{card['id']}/assign", json={"sprint_id": sprint["id"]})
    authed_client.delete(f"/api/sprints/{sprint['id']}")
    board_card = authed_client.get("/api/board").json()["columns"][0]["cards"][0]
    assert board_card["sprint_id"] is None


def test_sprints_isolated_per_board(authed_client):
    authed_client.post("/api/sprints", json={"name": "Board1Sprint"})
    authed_client.post("/api/boards", json={"name": "Board2"})
    boards = authed_client.get("/api/boards").json()
    board2 = next(b for b in boards if b["name"] == "Board2")
    sprints2 = authed_client.get(f"/api/sprints?board_id={board2['id']}").json()
    assert not any(s["name"] == "Board1Sprint" for s in sprints2)


def test_sprints_require_auth(client):
    res = client.get("/api/sprints")
    assert res.status_code == 401


# --- Burndown ---

def test_velocity_empty(authed_client):
    r = authed_client.get("/api/sprints/velocity")
    assert r.status_code == 200
    assert r.json() == []


def test_velocity_only_completed_sprints(authed_client):
    authed_client.post("/api/sprints", json={"name": "Active"})
    s2 = authed_client.post("/api/sprints", json={"name": "Done"}).json()
    authed_client.put(f"/api/sprints/{s2['id']}", json={"status": "completed"})
    r = authed_client.get("/api/sprints/velocity")
    assert r.status_code == 200
    data = r.json()
    assert len(data) == 1
    assert data[0]["name"] == "Done"


def test_velocity_includes_stats(authed_client):
    s = authed_client.post("/api/sprints", json={"name": "S1"}).json()
    board = authed_client.get("/api/board").json()
    done_col = board["columns"][-1]["id"]
    card = authed_client.post("/api/board/cards", json={
        "column_id": done_col, "title": "T", "details": "", "story_points": 3
    }).json()
    authed_client.post(f"/api/sprints/cards/{card['id']}/assign", json={"sprint_id": s["id"]})
    authed_client.put(f"/api/sprints/{s['id']}", json={"status": "completed"})
    r = authed_client.get("/api/sprints/velocity")
    data = r.json()
    assert data[0]["completed_points"] == 3
    assert data[0]["completed_cards"] == 1


def test_velocity_requires_auth(client):
    assert client.get("/api/sprints/velocity").status_code == 401


def test_burndown_no_dates(authed_client):
    sprint = authed_client.post("/api/sprints", json={"name": "S"}).json()
    r = authed_client.get(f"/api/sprints/{sprint['id']}/burndown")
    assert r.status_code == 200
    data = r.json()
    assert data["ideal"] == []
    assert data["actual"] == []


def test_burndown_with_dates_returns_ideal_line(authed_client):
    sprint = authed_client.post("/api/sprints", json={
        "name": "S", "start_date": "2026-06-01", "end_date": "2026-06-10"
    }).json()
    r = authed_client.get(f"/api/sprints/{sprint['id']}/burndown")
    assert r.status_code == 200
    data = r.json()
    # (end - start).days = 9, so range(10) = 10 points inclusive
    assert len(data["ideal"]) == 10
    assert data["ideal"][0]["remaining"] == data["total"]
    assert data["ideal"][-1]["remaining"] == 0


def test_burndown_requires_auth(client):
    r = client.get("/api/sprints/1/burndown")
    assert r.status_code == 401


def test_burndown_with_cards(authed_client):
    sprint = authed_client.post("/api/sprints", json={
        "name": "S", "start_date": "2026-05-01", "end_date": "2026-05-30"
    }).json()
    board = authed_client.get("/api/board").json()
    col_id = board["columns"][0]["id"]
    card = authed_client.post("/api/board/cards", json={
        "column_id": col_id, "title": "T", "details": "", "story_points": 8
    }).json()
    authed_client.post(f"/api/sprints/cards/{card['id']}/assign", json={"sprint_id": sprint["id"]})
    r = authed_client.get(f"/api/sprints/{sprint['id']}/burndown")
    assert r.status_code == 200
    data = r.json()
    assert data["total"] == 8
    assert data["use_points"] is True


# --- Activity log ---

def test_activity_requires_auth(client):
    assert client.get("/api/activity").status_code == 401


def test_activity_empty_initially(authed_client):
    r = authed_client.get("/api/activity")
    assert r.status_code == 200
    assert r.json() == []


def test_activity_logs_card_created(authed_client):
    board = authed_client.get("/api/board").json()
    col_id = board["columns"][0]["id"]
    authed_client.post("/api/board/cards", json={"column_id": col_id, "title": "My Task", "details": ""})
    r = authed_client.get("/api/activity")
    assert r.status_code == 200
    events = r.json()
    assert len(events) == 1
    assert events[0]["action"] == "card_created"
    assert events[0]["details"]["title"] == "My Task"
    assert events[0]["card_id"] is not None


def test_activity_logs_card_updated(authed_client):
    board = authed_client.get("/api/board").json()
    col_id = board["columns"][0]["id"]
    card = authed_client.post("/api/board/cards", json={"column_id": col_id, "title": "Old Title", "details": ""}).json()
    authed_client.put(f"/api/board/cards/{card['id']}", json={"title": "New Title", "details": ""})
    r = authed_client.get("/api/activity")
    actions = [e["action"] for e in r.json()]
    assert "card_updated" in actions


def test_activity_logs_card_deleted(authed_client):
    board = authed_client.get("/api/board").json()
    col_id = board["columns"][0]["id"]
    card = authed_client.post("/api/board/cards", json={"column_id": col_id, "title": "To Delete", "details": ""}).json()
    authed_client.delete(f"/api/board/cards/{card['id']}")
    r = authed_client.get("/api/activity")
    actions = [e["action"] for e in r.json()]
    assert "card_deleted" in actions


def test_activity_logs_sprint_status(authed_client):
    sprint = authed_client.post("/api/sprints", json={"name": "Sprint X"}).json()
    authed_client.put(f"/api/sprints/{sprint['id']}", json={"status": "active"})
    r = authed_client.get("/api/activity")
    actions = [e["action"] for e in r.json()]
    assert "sprint_status" in actions


def test_activity_logs_card_moved(authed_client):
    board = authed_client.get("/api/board").json()
    src_col = board["columns"][0]["id"]
    tgt_col = board["columns"][1]["id"]
    card = authed_client.post("/api/board/cards", json={"column_id": src_col, "title": "Moveable", "details": ""}).json()
    authed_client.put(f"/api/board/cards/{card['id']}/move", json={"column_id": tgt_col, "position": 0})
    r = authed_client.get("/api/activity")
    actions = [e["action"] for e in r.json()]
    assert "card_moved" in actions
