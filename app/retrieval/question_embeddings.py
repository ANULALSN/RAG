"""Persistence for question-paper embeddings, separate from material RAG vectors."""

from __future__ import annotations

from hashlib import sha256
from typing import Iterable

from qdrant_client.models import Distance, PointStruct, VectorParams

from app.retrieval.embeddings import EMBED_MODEL, embed_text
from app.retrieval.qdrant_store import get_qdrant_client


QUESTION_EMBEDDINGS_COLLECTION = "question_embeddings"


class MissingQuestionEmbeddingsError(RuntimeError):
    """Raised when an indexed question has no valid persisted vector."""


def question_text_hash(text: str) -> str:
    """Hash the exact text submitted to the embedding model."""
    return sha256(text.encode("utf-8")).hexdigest()


def _collection_exists(client) -> bool:
    return QUESTION_EMBEDDINGS_COLLECTION in {
        collection.name
        for collection in client.get_collections().collections
    }


def _vector_size(client) -> int:
    config = client.get_collection(
        QUESTION_EMBEDDINGS_COLLECTION
    ).config.params.vectors

    if not isinstance(config, VectorParams):
        raise RuntimeError(
            "Question embedding collection must use a single unnamed vector."
        )

    if config.distance != Distance.COSINE:
        raise RuntimeError(
            "Question embedding collection must use cosine distance."
        )

    return config.size


def ensure_question_embedding_collection(
    vector_size: int | None = None,
) -> int:
    """Create the local question collection or validate its vector dimension."""
    client = get_qdrant_client()

    if _collection_exists(client):
        size = _vector_size(client)
        if vector_size is not None and size != vector_size:
            raise RuntimeError(
                "Question embedding vector dimension does not match the configured collection."
            )
        return size

    if vector_size is None:
        raise RuntimeError(
            "A vector size is required to create the question embedding collection."
        )

    client.create_collection(
        collection_name=QUESTION_EMBEDDINGS_COLLECTION,
        vectors_config=VectorParams(
            size=vector_size,
            distance=Distance.COSINE,
        ),
    )
    return vector_size


def _payload_for(question, subject_id: str) -> dict[str, str]:
    return {
        "question_id": question.id,
        "question_paper_id": question.question_paper_id,
        "subject_id": subject_id,
        "embedding_model": EMBED_MODEL,
        "question_text_hash": question_text_hash(question.text),
    }


def _is_valid_point(point, question, subject_id: str) -> bool:
    payload = point.payload or {}
    vector = point.vector

    return (
        isinstance(vector, list)
        and bool(vector)
        and payload.get("question_id") == question.id
        and payload.get("question_paper_id") == question.question_paper_id
        and payload.get("subject_id") == subject_id
        and payload.get("embedding_model") == EMBED_MODEL
        and payload.get("question_text_hash") == question_text_hash(question.text)
    )


def _retrieve_points(question_ids: list[str]):
    client = get_qdrant_client()
    if not question_ids or not _collection_exists(client):
        return {}

    points = client.retrieve(
        collection_name=QUESTION_EMBEDDINGS_COLLECTION,
        ids=question_ids,
        with_payload=True,
        with_vectors=True,
    )
    return {
        (point.payload or {}).get("question_id"): point
        for point in points
        if (point.payload or {}).get("question_id")
    }


def persist_question_embeddings(
    questions: Iterable,
    subject_id: str,
) -> int:
    """Persist missing or stale question vectors using stable question UUIDs.

    Material chunks stay in ``msc_knowledge``; question vectors need their own
    identifiers and validation metadata for repetition analysis.
    """
    question_list = list(questions)
    if not question_list:
        return 0

    client = get_qdrant_client()
    existing_collection = _collection_exists(client)
    existing_points = (
        _retrieve_points([question.id for question in question_list])
        if existing_collection
        else {}
    )

    points: list[PointStruct] = []
    expected_size = _vector_size(client) if existing_collection else None

    for question in question_list:
        existing = existing_points.get(question.id)
        if existing is not None and _is_valid_point(existing, question, subject_id):
            continue

        vector = embed_text(question.text)
        if expected_size is None:
            expected_size = ensure_question_embedding_collection(len(vector))
        elif len(vector) != expected_size:
            raise RuntimeError(
                "Ollama returned an embedding dimension incompatible with question_embeddings."
            )

        points.append(
            PointStruct(
                id=question.id,
                vector=vector,
                payload=_payload_for(question, subject_id),
            )
        )

    if points:
        client.upsert(
            collection_name=QUESTION_EMBEDDINGS_COLLECTION,
            points=points,
            wait=True,
        )

    return len(points)


def get_valid_question_embeddings(
    questions: Iterable,
    subject_id: str,
) -> dict[str, list[float]]:
    """Return validated stored vectors without ever calling Ollama.

    Repeated-question requests must remain read-only and fast. Missing or stale
    vectors require the deliberate backfill/reindex path instead.
    """
    question_list = list(questions)
    points = _retrieve_points([question.id for question in question_list])
    embeddings: dict[str, list[float]] = {}
    missing: list[str] = []

    for question in question_list:
        point = points.get(question.id)
        if point is None or not _is_valid_point(point, question, subject_id):
            missing.append(question.id)
            continue
        embeddings[question.id] = point.vector

    if missing:
        raise MissingQuestionEmbeddingsError(
            "Missing or stale question embeddings for "
            f"{len(missing)} question(s). Run scripts/backfill_question_embeddings.py."
        )

    return embeddings