import json
import os
import sqlite3
from typing import Annotated, Literal, Union

import httpx
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import PlainTextResponse
from pydantic import BaseModel, Field

from database import db_conn
from deps import get_current_user
from routers.board import (
    BoardOp,
    BoardResponse,
    apply_operation,
    fetch_board,
    get_user_board_id,
)

router = APIRouter()


# --- Models ---

class BoardUpdate(BaseModel):
    operations: list[BoardOp] = []


class AIChatResponse(BaseModel):
    reply: str
    board_update: BoardUpdate | None = None


class ChatMessage(BaseModel):
    role: str
    content: str


class ChatRequest(BaseModel):
    message: str
    history: list[ChatMessage] = []
    board_id: int | None = None


# --- Helpers ---

def build_system_prompt(board: BoardResponse) -> str:
    board_json = json.dumps(board.model_dump(), indent=2)
    return f"""You are an expert Agile project management assistant embedded in a Kanban board. Help the user plan sprints, manage tasks, estimate effort, and prioritize work.

Current board state (use these exact integer IDs in operations):
{board_json}

You MUST respond with valid JSON only, in this exact structure:
{{
  "reply": "<your conversational response>",
  "board_update": {{
    "operations": [<list of operations, or empty []>]
  }}
}}

Set board_update to null if no board changes are needed:
{{
  "reply": "<your response>",
  "board_update": null
}}

Supported operations (all IDs are integers from the board state above):
- {{"type": "create_card", "column_id": <int>, "title": "<str>", "details": "<str>", "priority": "<none|low|medium|high|urgent>", "due_date": "<YYYY-MM-DD or null>", "story_points": <int or null>}}
- {{"type": "update_card", "card_id": <int>, "title": "<str>", "details": "<str>", "priority": "<none|low|medium|high|urgent>", "due_date": "<YYYY-MM-DD or null>", "story_points": <int or null>}}
- {{"type": "delete_card", "card_id": <int>}}
- {{"type": "move_card", "card_id": <int>, "column_id": <int>, "position": <int>}}
- {{"type": "rename_column", "column_id": <int>, "title": "<str>"}}

position is the 0-based index within the target column.
When helping with agile planning: suggest story points (Fibonacci: 1,2,3,5,8,13), set priorities based on business value and urgency, and recommend due dates aligned with sprint goals. Be concise and actionable."""


# --- Routes ---

@router.get("/api/ai/ping", response_class=PlainTextResponse)
def ai_ping():
    api_key = os.getenv("OPENROUTER_API_KEY", "")
    if not api_key:
        raise HTTPException(status_code=500, detail="OPENROUTER_API_KEY not configured")
    resp = httpx.post(
        "https://openrouter.ai/api/v1/chat/completions",
        headers={"Authorization": f"Bearer {api_key}"},
        json={
            "model": "openai/gpt-oss-120b",
            "messages": [{"role": "user", "content": "What is 2+2?"}],
        },
        timeout=30,
    )
    resp.raise_for_status()
    return resp.json()["choices"][0]["message"]["content"]


@router.post("/api/chat")
def chat(
    body: ChatRequest,
    username: Annotated[str, Depends(get_current_user)],
    conn: sqlite3.Connection = Depends(db_conn),
):
    api_key = os.getenv("OPENROUTER_API_KEY", "")
    if not api_key:
        raise HTTPException(status_code=500, detail="OPENROUTER_API_KEY not configured")

    board = fetch_board(username, conn, body.board_id)
    messages = [{"role": "system", "content": build_system_prompt(board)}]
    for msg in body.history:
        messages.append({"role": msg.role, "content": msg.content})
    messages.append({"role": "user", "content": body.message})

    resp = httpx.post(
        "https://openrouter.ai/api/v1/chat/completions",
        headers={"Authorization": f"Bearer {api_key}"},
        json={
            "model": "openai/gpt-oss-120b",
            "messages": messages,
            "response_format": {"type": "json_object"},
        },
        timeout=60,
    )
    resp.raise_for_status()
    content = resp.json()["choices"][0]["message"]["content"]

    try:
        ai_resp = AIChatResponse.model_validate_json(content)
    except Exception:
        return {"reply": "I had trouble processing that. Please try again.", "board_updated": False}

    board_updated = False
    if ai_resp.board_update and ai_resp.board_update.operations:
        board_id = get_user_board_id(username, conn, body.board_id)
        for op in ai_resp.board_update.operations:
            try:
                apply_operation(op, board_id, conn)
                board_updated = True
            except Exception as e:
                print(f"[chat] op {op} failed: {e}")
        conn.commit()

    return {"reply": ai_resp.reply, "board_updated": board_updated}
