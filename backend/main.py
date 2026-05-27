from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles

from database import init_db
from routers import ai, auth, board
from routers import boards as boards_router
from routers import labels as labels_router
from routers import checklist as checklist_router
from routers import comments as comments_router
from routers import sprints as sprints_router
from routers import activity as activity_router


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    yield


app = FastAPI(lifespan=lifespan)


@app.get("/api/health")
def health():
    return {"status": "ok"}


app.include_router(auth.router)
app.include_router(boards_router.router)
app.include_router(board.router)
app.include_router(labels_router.router)
app.include_router(checklist_router.router)
app.include_router(comments_router.router)
app.include_router(sprints_router.router)
app.include_router(activity_router.router)
app.include_router(ai.router)

static_dir = Path(__file__).parent / "static"
if static_dir.exists():
    app.mount("/", StaticFiles(directory=str(static_dir), html=True), name="static")
