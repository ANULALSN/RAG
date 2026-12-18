import re
import json

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from app.db.chat_repository import create_message
from app.api.schemas import ChatMessageCreateRequest

from app.api.schemas import (
    ChatCreateRequest,
    ChatMessageResponse,
    ChatResponse,
)
from app.db.chat_repository import (
    create_chat,
    delete_chat,
    get_chat,
    get_chat_messages,
    get_chats_by_subject,
)
from app.api.subjects import require_active_subject
from app.db.database import get_db


router = APIRouter(
    tags=["Chats"],
)

_rag_pipeline = None


def set_rag_pipeline(rag):
    global _rag_pipeline
    _rag_pipeline = rag

# --------------------------------------------------
# Create chat
# --------------------------------------------------

@router.post(
    "/subjects/{subject_id}/chats",
    response_model=ChatResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_chat_endpoint(
    subject_id: str,
    request: ChatCreateRequest,
    db: Session = Depends(get_db),
):
    require_active_subject(db, subject_id)

    chat = create_chat(
        db=db,
        subject_id=subject_id,
        title=request.title,
    )

    return chat


# --------------------------------------------------
# List chats for subject
# --------------------------------------------------

@router.get(
    "/subjects/{subject_id}/chats",
    response_model=list[ChatResponse],
)
def list_chats_endpoint(
    subject_id: str,
    db: Session = Depends(get_db),
):
    require_active_subject(db, subject_id)

    return get_chats_by_subject(
        db=db,
        subject_id=subject_id,
    )


# --------------------------------------------------
# Get chat
# --------------------------------------------------

@router.get(
    "/chats/{chat_id}",
    response_model=ChatResponse,
)
def get_chat_endpoint(
    chat_id: str,
    db: Session = Depends(get_db),
):

    chat = get_chat(
        db=db,
        chat_id=chat_id,
    )

    if chat is None:
        raise HTTPException(
            status_code=404,
            detail="Chat not found.",
        )

    require_active_subject(db, chat.subject_id)

    return chat


# --------------------------------------------------
# Delete chat
# --------------------------------------------------

@router.delete(
    "/chats/{chat_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
def delete_chat_endpoint(
    chat_id: str,
    db: Session = Depends(get_db),
):
    chat = get_chat(db=db, chat_id=chat_id)
    if chat is None:
        raise HTTPException(
            status_code=404,
            detail="Chat not found.",
        )

    require_active_subject(db, chat.subject_id)

    deleted = delete_chat(
        db=db,
        chat_id=chat_id,
    )

    if not deleted:
        raise HTTPException(
            status_code=404,
            detail="Chat not found.",
        )

    return None


# --------------------------------------------------
# Get chat messages
# --------------------------------------------------

@router.get(
    "/chats/{chat_id}/messages",
    response_model=list[ChatMessageResponse],
)
def get_messages_endpoint(
    chat_id: str,
    db: Session = Depends(get_db),
):

    chat = get_chat(
        db=db,
        chat_id=chat_id,
    )

    if chat is None:
        raise HTTPException(
            status_code=404,
            detail="Chat not found.",
        )

    require_active_subject(db, chat.subject_id)

    messages = get_chat_messages(
        db=db,
        chat_id=chat_id,
    )

    response = []

    for message in messages:

        try:
            sources = (
                json.loads(message.sources)
                if message.sources
                else []
            )

        except json.JSONDecodeError:
            sources = []

        response.append(
            ChatMessageResponse(
                id=message.id,
                chat_id=message.chat_id,
                role=message.role,
                content=message.content,
                created_at=message.created_at,
                abstained=message.abstained,
                best_score=message.best_score,
                relevance_threshold=(
                    message.relevance_threshold
                ),
                retrieved_count=(
                    message.retrieved_count
                ),
                sources=sources,
            )
        )

    return response

def _prepare_chat_turn(
    db: Session,
    chat_id: str,
    raw_content: str,
):
    chat = get_chat(db=db, chat_id=chat_id)
    if chat is None:
        raise HTTPException(
            status_code=404,
            detail="Chat not found.",
        )

    require_active_subject(db, chat.subject_id)

    question = raw_content.strip()
    if not question:
        raise HTTPException(
            status_code=422,
            detail="Message cannot be empty.",
        )

    if chat.title == "New Chat":
        existing_messages = get_chat_messages(db=db, chat_id=chat.id)
        has_user_message = any(m.role == "user" for m in existing_messages)
        if not has_user_message:
            title = re.sub(r"\s+", " ", question).strip()
            if len(title) > 42:
                title = title[:41].rstrip() + "…"
            if title:
                title = title[0].upper() + title[1:]
            chat.title = title

    create_message(
        db=db,
        chat_id=chat.id,
        role="user",
        content=question,
    )

    return chat, question


def _serialize_messages(messages) -> list[ChatMessageResponse]:
    response = []
    for message in messages:
        try:
            sources = json.loads(message.sources) if message.sources else []
        except json.JSONDecodeError:
            sources = []

        response.append(
            ChatMessageResponse(
                id=message.id,
                chat_id=message.chat_id,
                role=message.role,
                content=message.content,
                created_at=message.created_at,
                abstained=message.abstained,
                best_score=message.best_score,
                relevance_threshold=message.relevance_threshold,
                retrieved_count=message.retrieved_count,
                sources=sources,
            )
        )
    return response


@router.post(
    "/chats/{chat_id}/messages",
    response_model=list[ChatMessageResponse],
)
def send_chat_message(
    chat_id: str,
    request: ChatMessageCreateRequest,
    db: Session = Depends(get_db),
):
    chat, question = _prepare_chat_turn(db, chat_id, request.content)

    try:
        if _rag_pipeline is None:
            raise HTTPException(
                status_code=500,
                detail="RAG pipeline is not initialized.",
            )

        result = _rag_pipeline.ask(
            question,
            subject_id=chat.subject_id,
        )
    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail=f"RAG pipeline error: {str(exc)}",
        )

    sources_json = json.dumps(result.get("sources", []))

    create_message(
        db=db,
        chat_id=chat.id,
        role="assistant",
        content=result["answer"],
        abstained=result["abstained"],
        best_score=result["best_score"],
        relevance_threshold=0.70,
        retrieved_count=None,
        sources=sources_json,
    )

    messages = get_chat_messages(db=db, chat_id=chat.id)
    return _serialize_messages(messages)


@router.post("/chats/{chat_id}/messages/stream")
def send_chat_message_stream(
    chat_id: str,
    request: ChatMessageCreateRequest,
    db: Session = Depends(get_db),
):
    if _rag_pipeline is None:
        raise HTTPException(
            status_code=500,
            detail="RAG pipeline is not initialized.",
        )

    chat, question = _prepare_chat_turn(db, chat_id, request.content)
    subject_id = chat.subject_id
    persisted_chat_id = chat.id

    def event_stream():
        try:
            for event in _rag_pipeline.ask_stream(question, subject_id=subject_id):
                if event["type"] == "done":
                    result = event["result"]
                    sources_json = json.dumps(result.get("sources", []))
                    create_message(
                        db=db,
                        chat_id=persisted_chat_id,
                        role="assistant",
                        content=result["answer"],
                        abstained=result["abstained"],
                        best_score=result["best_score"],
                        relevance_threshold=0.70,
                        retrieved_count=None,
                        sources=sources_json,
                    )
                    messages = get_chat_messages(db=db, chat_id=persisted_chat_id)
                    serialized = [
                        m.model_dump(mode="json")
                        for m in _serialize_messages(messages)
                    ]
                    yield f"data: {json.dumps({'type': 'done', 'messages': serialized})}\n\n"
                else:
                    yield f"data: {json.dumps(event)}\n\n"
        except Exception as exc:
            yield f"data: {json.dumps({'type': 'error', 'detail': str(exc)})}\n\n"

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
        },
    )