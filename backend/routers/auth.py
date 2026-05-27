import sqlite3
from typing import Annotated

import bcrypt
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import JSONResponse
from pydantic import BaseModel

from database import db_conn, seed_user, create_default_board
from deps import create_token, get_current_user

router = APIRouter(prefix="/api/auth")


def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode(), bcrypt.gensalt()).decode()


def verify_password(password: str, hashed: str) -> bool:
    return bcrypt.checkpw(password.encode(), hashed.encode())


class LoginRequest(BaseModel):
    username: str
    password: str


class RegisterRequest(BaseModel):
    username: str
    password: str


def _set_session_cookie(response: JSONResponse, username: str) -> None:
    token = create_token(username)
    response.set_cookie(key="session", value=token, httponly=True, samesite="lax")


@router.post("/register", status_code=201)
def register(
    body: RegisterRequest,
    conn: sqlite3.Connection = Depends(db_conn),
):
    if len(body.username.strip()) < 2:
        raise HTTPException(status_code=422, detail="Username must be at least 2 characters")
    if len(body.password) < 6:
        raise HTTPException(status_code=422, detail="Password must be at least 6 characters")

    existing = conn.execute("SELECT id FROM users WHERE username = ?", (body.username,)).fetchone()
    if existing:
        raise HTTPException(status_code=409, detail="Username already taken")

    password_hash = hash_password(body.password)
    cur = conn.execute(
        "INSERT INTO users (username, password_hash) VALUES (?, ?)",
        (body.username, password_hash),
    )
    user_id = cur.lastrowid
    create_default_board(user_id, conn)
    conn.commit()

    response = JSONResponse({"ok": True}, status_code=201)
    _set_session_cookie(response, body.username)
    return response


@router.post("/login")
def login(
    credentials: LoginRequest,
    conn: sqlite3.Connection = Depends(db_conn),
):
    user = conn.execute(
        "SELECT id, password_hash FROM users WHERE username = ?",
        (credentials.username,),
    ).fetchone()

    if user is None:
        # Legacy fallback: allow "user"/"password" for first-time seed
        if credentials.username == "user" and credentials.password == "password":
            seed_user(credentials.username, conn)
            response = JSONResponse({"ok": True})
            _set_session_cookie(response, credentials.username)
            return response
        raise HTTPException(status_code=401, detail="Invalid credentials")

    password_hash = user["password_hash"]
    if password_hash is None:
        # Legacy user without hash — accept any password and set hash
        hashed = hash_password(credentials.password)
        conn.execute("UPDATE users SET password_hash = ? WHERE id = ?", (hashed, user["id"]))
        conn.commit()
    elif not verify_password(credentials.password, password_hash):
        raise HTTPException(status_code=401, detail="Invalid credentials")

    response = JSONResponse({"ok": True})
    _set_session_cookie(response, credentials.username)
    return response


@router.post("/logout")
def logout():
    response = JSONResponse({"ok": True})
    response.delete_cookie(key="session")
    return response


@router.get("/me")
def me(
    username: Annotated[str, Depends(get_current_user)],
    conn: sqlite3.Connection = Depends(db_conn),
):
    row = conn.execute("SELECT display_name FROM users WHERE username = ?", (username,)).fetchone()
    display_name = row["display_name"] if row and row["display_name"] else None
    return {"username": username, "display_name": display_name}


class UpdateProfileRequest(BaseModel):
    display_name: str | None = None
    current_password: str | None = None
    new_password: str | None = None


@router.patch("/profile")
def update_profile(
    body: UpdateProfileRequest,
    username: Annotated[str, Depends(get_current_user)],
    conn: sqlite3.Connection = Depends(db_conn),
):
    user = conn.execute("SELECT id, password_hash FROM users WHERE username = ?", (username,)).fetchone()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    if body.new_password is not None:
        if len(body.new_password) < 6:
            raise HTTPException(status_code=422, detail="Password must be at least 6 characters")
        if not body.current_password:
            raise HTTPException(status_code=422, detail="Current password required")
        if user["password_hash"] and not verify_password(body.current_password, user["password_hash"]):
            raise HTTPException(status_code=401, detail="Current password is incorrect")
        new_hash = hash_password(body.new_password)
        conn.execute("UPDATE users SET password_hash = ? WHERE id = ?", (new_hash, user["id"]))

    if body.display_name is not None:
        name = body.display_name.strip()
        conn.execute("UPDATE users SET display_name = ? WHERE id = ?", (name or None, user["id"]))

    conn.commit()
    row = conn.execute("SELECT display_name FROM users WHERE id = ?", (user["id"],)).fetchone()
    return {"username": username, "display_name": row["display_name"]}
