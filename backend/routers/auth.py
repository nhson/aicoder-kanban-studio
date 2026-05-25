import sqlite3
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import JSONResponse
from pydantic import BaseModel

from database import db_conn, seed_user
from deps import create_token, get_current_user

router = APIRouter(prefix="/api/auth")


class LoginRequest(BaseModel):
    username: str
    password: str


@router.post("/login")
def login(
    credentials: LoginRequest,
    conn: sqlite3.Connection = Depends(db_conn),
):
    if credentials.username != "user" or credentials.password != "password":
        raise HTTPException(status_code=401, detail="Invalid credentials")
    seed_user(credentials.username, conn)
    token = create_token()
    response = JSONResponse({"ok": True})
    response.set_cookie(key="session", value=token, httponly=True, samesite="lax")
    return response


@router.post("/logout")
def logout():
    response = JSONResponse({"ok": True})
    response.delete_cookie(key="session")
    return response


@router.get("/me")
def me(username: Annotated[str, Depends(get_current_user)]):
    return {"username": username}
