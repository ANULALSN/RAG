from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.api.schemas import (
    RecentChatResponse,
    SubjectCreateRequest,
    SubjectDashboardResponse,
    SubjectResponse,
    SubjectUpdateRequest,
)
from app.db.chat_repository import get_chats_by_subject
from app.db.database import get_db
from app.db.models import Subject
from app.db.subject_repository import (
    DuplicateSubjectNameError,
    SubjectArchivedError,
    archive_subject,
    create_subject,
    get_subject_by_id,
    list_subjects,
    rename_subject,
    restore_subject,
)


router = APIRouter(
    prefix="/subjects",
    tags=["Subjects"],
)

_rag_pipeline = None


def set_rag_pipeline(rag):
    global _rag_pipeline
    _rag_pipeline = rag


def require_active_subject(db: Session, subject_id: str) -> Subject:
    """Centralized subject validation used across all subject-scoped endpoints."""
    subject = get_subject_by_id(db, subject_id)

    if subject is None:
        raise HTTPException(
            status_code=404,
            detail="Subject not found.",
        )

    if subject.is_archived:
        raise HTTPException(
            status_code=409,
            detail="Subject is archived.",
        )

    return subject


# --------------------------------------------------
# GET /subjects
# --------------------------------------------------

@router.get(
    "",
    response_model=list[SubjectResponse],
)
def list_active_subjects(db: Session = Depends(get_db)):
    return list_subjects(db, archived=False)


# --------------------------------------------------
# GET /subjects/archived
# --------------------------------------------------

@router.get(
    "/archived",
    response_model=list[SubjectResponse],
)
def list_archived_subjects(db: Session = Depends(get_db)):
    return list_subjects(db, archived=True)


# --------------------------------------------------
# POST /subjects
# --------------------------------------------------

@router.post(
    "",
    response_model=SubjectResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_subject_endpoint(
    request: SubjectCreateRequest,
    db: Session = Depends(get_db),
):
    try:
        return create_subject(
            db,
            name=request.name,
            short_name=request.short_name,
        )
    except DuplicateSubjectNameError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


# --------------------------------------------------
# GET /subjects/{subject_id}
# --------------------------------------------------

@router.get(
    "/{subject_id}",
    response_model=SubjectResponse,
)
def get_subject_endpoint(
    subject_id: str,
    db: Session = Depends(get_db),
):
    return require_active_subject(db, subject_id)


# --------------------------------------------------
# PATCH /subjects/{subject_id}
# --------------------------------------------------

@router.patch(
    "/{subject_id}",
    response_model=SubjectResponse,
)
def rename_subject_endpoint(
    subject_id: str,
    request: SubjectUpdateRequest,
    db: Session = Depends(get_db),
):
    subject = require_active_subject(db, subject_id)

    try:
        return rename_subject(
            db,
            subject,
            name=request.name,
            short_name=request.short_name,
        )
    except DuplicateSubjectNameError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    except SubjectArchivedError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


# --------------------------------------------------
# POST /subjects/{subject_id}/archive
# --------------------------------------------------

@router.post(
    "/{subject_id}/archive",
    response_model=SubjectResponse,
)
def archive_subject_endpoint(
    subject_id: str,
    db: Session = Depends(get_db),
):
    subject = get_subject_by_id(db, subject_id)
    if subject is None:
        raise HTTPException(status_code=404, detail="Subject not found.")

    try:
        archived = archive_subject(db, subject)
    except SubjectArchivedError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc

    if _rag_pipeline is not None:
        _rag_pipeline.invalidate_cache(subject_id)

    return archived


# --------------------------------------------------
# POST /subjects/{subject_id}/restore
# --------------------------------------------------

@router.post(
    "/{subject_id}/restore",
    response_model=SubjectResponse,
)
def restore_subject_endpoint(
    subject_id: str,
    db: Session = Depends(get_db),
):
    subject = get_subject_by_id(db, subject_id)
    if subject is None:
        raise HTTPException(status_code=404, detail="Subject not found.")

    try:
        return restore_subject(db, subject)
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc


# --------------------------------------------------
# GET /subjects/{subject_id}/dashboard
# --------------------------------------------------

@router.get(
    "/{subject_id}/dashboard",
    response_model=SubjectDashboardResponse,
)
def get_subject_dashboard(
    subject_id: str,
    db: Session = Depends(get_db),
):
    subject = require_active_subject(db, subject_id)

    chats = get_chats_by_subject(
        db=db,
        subject_id=subject_id,
    )

    recent_chat = None
    if chats:
        chat = chats[0]
        recent_chat = RecentChatResponse(
            id=chat.id,
            title=chat.title,
            updated_at=chat.updated_at,
        )

    return SubjectDashboardResponse(
        subject=subject,
        stats={
            "materials": None,
            "questions": 0,
            "quiz_score": None,
            "weak_topics": 0,
        },
        recent_chat=recent_chat,
        frequently_asked=[],
    )
