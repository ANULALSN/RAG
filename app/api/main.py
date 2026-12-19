import os
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import APIRouter, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from app.db.database import init_db
from app.retrieval.qdrant_store import ensure_knowledge_collection

from app.api.chats import (
    router as chats_router,
    set_rag_pipeline,
)

from app.api.schemas import (
    QuestionRequest,
    QuestionResponse,
)
from app.orchestration.rag_pipeline import (
    RAGPipeline,
)
from app.api.subjects import (
    router as subjects_router,
    set_rag_pipeline as set_subjects_rag_pipeline,
)
from app.api.materials import (
    router as materials_router,
    set_rag_pipeline as set_materials_rag_pipeline,
)
from app.api.question_papers import router as question_papers_router
from app.api.quizzes import router as quizzes_router


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    ensure_knowledge_collection()
    yield
    rag.close()


app = FastAPI(
    title="MSc RAG API",
    description=(
        "Course-grounded Retrieval-Augmented Generation API "
        "for MSc Computer Science course material."
    ),
    version="1.0.0",
    lifespan=lifespan,
)


_cors_origins = [
    origin.strip()
    for origin in os.getenv(
        "CORS_ORIGINS",
        "http://localhost:5173,http://127.0.0.1:5173",
    ).split(",")
    if origin.strip()
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=_cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
api_router = APIRouter(prefix="/api")
api_router.include_router(subjects_router)
api_router.include_router(chats_router)
api_router.include_router(materials_router)
api_router.include_router(question_papers_router)
api_router.include_router(quizzes_router)


@api_router.get("/health")
@app.get("/health")
def health_check():
    return {
        "status": "ok"
    }


@api_router.post(
    "/ask",
    response_model=QuestionResponse,
)
@app.post(
    "/ask",
    response_model=QuestionResponse,
    include_in_schema=False,
)
def ask_question(
    request: QuestionRequest,
):

    try:
        result = rag.ask(
            request.question
        )

        return QuestionResponse(
            question=request.question,
            answer=result["answer"],
            abstained=result["abstained"],
            best_score=result["best_score"],
            sources=result["sources"],
        )

    except Exception as exc:

        raise HTTPException(
            status_code=500,
            detail=f"RAG pipeline error: {str(exc)}",
        )


app.include_router(api_router)




rag = RAGPipeline()

set_rag_pipeline(rag)
set_materials_rag_pipeline(rag)
set_subjects_rag_pipeline(rag)


_BASE_DIR = Path(__file__).resolve().parents[2]
_FRONTEND_DIST = (_BASE_DIR / "frontend" / "dist").resolve()


def mount_frontend(target_app: FastAPI, frontend_dist: Path = _FRONTEND_DIST) -> None:
    resolved_dist = frontend_dist.resolve()
    if not resolved_dist.is_dir():
        return
    assets_dir = resolved_dist / "assets"
    if assets_dir.is_dir():
        target_app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="assets")

    @target_app.get("/{full_path:path}", include_in_schema=False)
    def serve_spa(full_path: str):
        if full_path == "api" or full_path.startswith("api/"):
            raise HTTPException(status_code=404, detail="Not found")
        candidate = (resolved_dist / full_path).resolve()
        if full_path and candidate.is_relative_to(resolved_dist) and candidate.is_file():
            return FileResponse(candidate)
        return FileResponse(resolved_dist / "index.html")


if os.getenv("SERVE_FRONTEND", "").lower() in {"1", "true", "yes"}:
    mount_frontend(app)