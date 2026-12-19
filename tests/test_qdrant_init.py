"""Isolated tests for fresh-install Qdrant collection initialization and API upload."""

from __future__ import annotations

from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from pptx import Presentation
from qdrant_client import QdrantClient
from qdrant_client.models import Distance, PointStruct, VectorParams
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.api import main as api_main
from app.api import materials as api_materials
from app.db import database as db_module
from app.ingestion.material_ingestion import ingest_pptx
from app.orchestration.rag_pipeline import RAGPipeline
from app.retrieval import qdrant_store
from app.retrieval.qdrant_store import (
    KNOWLEDGE_COLLECTION_NAME,
    KNOWLEDGE_DISTANCE,
    KNOWLEDGE_VECTOR_SIZE,
    ensure_knowledge_collection,
)
from app.retrieval.question_embeddings import (
    QUESTION_EMBEDDINGS_COLLECTION,
    get_valid_question_embeddings,
    persist_question_embeddings,
)


def _create_sample_pptx(path: Path, title: str, body: str) -> Path:
    prs = Presentation()
    slide = prs.slides.add_slide(prs.slide_layouts[1])
    slide.shapes.title.text = title
    slide.placeholders[1].text = body
    prs.save(path)
    return path


def _make_vector(seed: float = 0.5) -> list[float]:
    return [seed] * KNOWLEDGE_VECTOR_SIZE


def test_fresh_empty_qdrant_initializes_knowledge_collection(tmp_path):
    qdrant_dir = tmp_path / "qdrant"
    client = QdrantClient(path=str(qdrant_dir))
    try:
        assert client.get_collections().collections == []

        ensure_knowledge_collection(client)

        names = {c.name for c in client.get_collections().collections}
        assert KNOWLEDGE_COLLECTION_NAME in names

        vectors_cfg = client.get_collection(
            KNOWLEDGE_COLLECTION_NAME
        ).config.params.vectors
        assert isinstance(vectors_cfg, VectorParams)
        assert vectors_cfg.size == KNOWLEDGE_VECTOR_SIZE
        assert vectors_cfg.distance == KNOWLEDGE_DISTANCE
    finally:
        client.close()


def test_repeated_initialization_preserves_existing_vectors_and_metadata(tmp_path):
    qdrant_dir = tmp_path / "qdrant"
    client = QdrantClient(path=str(qdrant_dir))
    try:
        ensure_knowledge_collection(client)

        point_id = str(uuid4())
        vector = _make_vector(0.25)
        payload = {
            "subject_id": "big-data",
            "material_id": "mat-1",
            "document": "lecture1.pptx",
            "slide": 1,
            "text": "MapReduce processes large datasets in parallel.",
        }
        client.upsert(
            collection_name=KNOWLEDGE_COLLECTION_NAME,
            points=[PointStruct(id=point_id, vector=vector, payload=payload)],
            wait=True,
        )

        # Re-run initialization multiple times
        ensure_knowledge_collection(client)
        ensure_knowledge_collection(client)

        retrieved = client.retrieve(
            collection_name=KNOWLEDGE_COLLECTION_NAME,
            ids=[point_id],
            with_payload=True,
            with_vectors=True,
        )
        assert len(retrieved) == 1
        assert retrieved[0].payload == payload
        assert len(retrieved[0].vector) == KNOWLEDGE_VECTOR_SIZE
    finally:
        client.close()


def test_existing_installation_continues_working_untouched(tmp_path):
    qdrant_dir = tmp_path / "qdrant"
    client = QdrantClient(path=str(qdrant_dir))
    try:
        # Simulate pre-existing msc_knowledge + question_embeddings collections
        client.create_collection(
            collection_name=KNOWLEDGE_COLLECTION_NAME,
            vectors_config=VectorParams(
                size=KNOWLEDGE_VECTOR_SIZE,
                distance=KNOWLEDGE_DISTANCE,
            ),
        )
        client.create_collection(
            collection_name=QUESTION_EMBEDDINGS_COLLECTION,
            vectors_config=VectorParams(
                size=KNOWLEDGE_VECTOR_SIZE,
                distance=Distance.COSINE,
            ),
        )

        existing_id = str(uuid4())
        client.upsert(
            collection_name=KNOWLEDGE_COLLECTION_NAME,
            points=[
                PointStruct(
                    id=existing_id,
                    vector=_make_vector(0.75),
                    payload={"text": "Existing chunk", "subject_id": "big-data"},
                )
            ],
            wait=True,
        )

        ensure_knowledge_collection(client)

        names = {c.name for c in client.get_collections().collections}
        assert KNOWLEDGE_COLLECTION_NAME in names
        assert QUESTION_EMBEDDINGS_COLLECTION in names
        points = client.retrieve(
            collection_name=KNOWLEDGE_COLLECTION_NAME,
            ids=[existing_id],
            with_payload=True,
        )
        assert len(points) == 1
        assert points[0].payload["text"] == "Existing chunk"
    finally:
        client.close()


@pytest.mark.parametrize(
    "vectors_config,expected_msg",
    [
        (VectorParams(size=384, distance=Distance.COSINE), "768 dimensions, found 384"),
        (VectorParams(size=768, distance=Distance.EUCLID), "Cosine"),
        ({"default": VectorParams(size=768, distance=Distance.COSINE)}, "single unnamed vector"),
    ],
)
def test_incompatible_existing_collection_raises_and_is_not_deleted(
    tmp_path,
    vectors_config,
    expected_msg,
):
    qdrant_dir = tmp_path / "qdrant"
    client = QdrantClient(path=str(qdrant_dir))
    try:
        client.create_collection(
            collection_name=KNOWLEDGE_COLLECTION_NAME,
            vectors_config=vectors_config,
        )
        if isinstance(vectors_config, VectorParams):
            client.upsert(
                collection_name=KNOWLEDGE_COLLECTION_NAME,
                points=[
                    PointStruct(
                        id=str(uuid4()),
                        vector=[0.1] * vectors_config.size,
                        payload={"keep": True},
                    )
                ],
                wait=True,
            )

        with pytest.raises(RuntimeError, match=expected_msg):
            ensure_knowledge_collection(client)

        # Collection must still exist and preserve its original point count
        names = {c.name for c in client.get_collections().collections}
        assert KNOWLEDGE_COLLECTION_NAME in names
        if isinstance(vectors_config, VectorParams):
            assert client.count(KNOWLEDGE_COLLECTION_NAME).count == 1
    finally:
        client.close()


def test_standalone_ingestion_and_retrieval_on_fresh_storage(tmp_path):
    qdrant_dir = tmp_path / "qdrant"
    pptx_path = _create_sample_pptx(
        tmp_path / "module1.pptx",
        "MapReduce Overview",
        "MapReduce splits large datasets into parallel map and reduce phases.",
    )
    client = QdrantClient(path=str(qdrant_dir))
    vector = _make_vector(0.5)

    try:
        with (
            patch("app.ingestion.material_ingestion.get_qdrant_client", return_value=client),
            patch("app.orchestration.rag_pipeline.get_qdrant_client", return_value=client),
            patch("app.ingestion.material_ingestion.embed_text", return_value=vector),
            patch("app.orchestration.rag_pipeline.embed_text", return_value=vector),
            patch(
                "app.orchestration.rag_pipeline.generate_answer",
                return_value="MapReduce splits datasets into map and reduce phases.",
            ),
        ):
            inserted = ingest_pptx(
                file_path=pptx_path,
                subject_id="big-data",
                material_id="mat-standalone",
            )
            assert inserted >= 1

            rag = RAGPipeline()
            result = rag.ask("What is MapReduce?", subject_id="big-data")
            assert result["abstained"] is False
            assert result["best_score"] >= 0.70
            assert "MapReduce" in result["answer"]
            assert len(result["sources"]) >= 1
    finally:
        client.close()


def test_fastapi_lifespan_fresh_install_api_upload_and_retrieval(tmp_path):
    qdrant_dir = tmp_path / "qdrant"
    db_path = tmp_path / "fresh.db"
    upload_dir = tmp_path / "uploads"
    upload_dir.mkdir(parents=True, exist_ok=True)
    pptx_path = _create_sample_pptx(
        tmp_path / "fresh_upload.pptx",
        "Hadoop HDFS",
        "HDFS stores large files across distributed commodity machines.",
    )

    engine = create_engine(
        f"sqlite:///{db_path}",
        connect_args={"check_same_thread": False},
    )
    TestSessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    client = QdrantClient(path=str(qdrant_dir))
    vector = _make_vector(0.6)
    original_rag = api_main.rag

    def override_get_db():
        db = TestSessionLocal()
        try:
            yield db
        finally:
            db.close()

    try:
        with (
            patch.object(db_module, "engine", engine),
            patch.object(db_module, "SessionLocal", TestSessionLocal),
            patch.object(qdrant_store, "get_qdrant_client", return_value=client),
            patch("app.api.main.ensure_knowledge_collection", wraps=ensure_knowledge_collection) as mock_ensure,
            patch("app.ingestion.material_ingestion.get_qdrant_client", return_value=client),
            patch("app.orchestration.rag_pipeline.get_qdrant_client", return_value=client),
            patch.object(api_materials, "UPLOAD_DIR", upload_dir),
            patch("app.ingestion.material_ingestion.embed_text", return_value=vector),
            patch("app.orchestration.rag_pipeline.embed_text", return_value=vector),
            patch(
                "app.orchestration.rag_pipeline.generate_answer",
                return_value="HDFS stores large files across distributed machines.",
            ),
        ):
            fresh_rag = RAGPipeline()
            api_main.rag = fresh_rag
            api_materials.set_rag_pipeline(fresh_rag)
            api_main.app.dependency_overrides[db_module.get_db] = override_get_db

            with TestClient(api_main.app) as http_client:
                assert mock_ensure.called
                names = {c.name for c in client.get_collections().collections}
                assert KNOWLEDGE_COLLECTION_NAME in names

                subjects_resp = http_client.get("/api/subjects")
                assert subjects_resp.status_code == 200
                subject_id = subjects_resp.json()[0]["id"]

                with pptx_path.open("rb") as f:
                    upload_resp = http_client.post(
                        f"/api/subjects/{subject_id}/materials",
                        files={
                            "file": (
                                "fresh_upload.pptx",
                                f,
                                "application/vnd.openxmlformats-officedocument.presentationml.presentation",
                            )
                        },
                    )
                assert upload_resp.status_code == 201, upload_resp.text
                body = upload_resp.json()
                assert body["status"] == "indexed"
                assert body["chunk_count"] >= 1

                ask_resp = http_client.post(
                    "/api/ask",
                    json={"question": "What does HDFS store?"},
                )
                assert ask_resp.status_code == 200, ask_resp.text
                ask_data = ask_resp.json()
                assert ask_data["abstained"] is False
                assert "HDFS" in ask_data["answer"]
                assert len(ask_data["sources"]) >= 1
    finally:
        api_main.app.dependency_overrides.pop(db_module.get_db, None)
        api_main.rag = original_rag
        api_materials.set_rag_pipeline(original_rag)
        engine.dispose()
        client.close()


def test_question_embeddings_lazy_behavior_unaffected(tmp_path):
    qdrant_dir = tmp_path / "qdrant"
    client = QdrantClient(path=str(qdrant_dir))
    q_item = SimpleNamespace(
        id=str(uuid4()),
        question_paper_id=str(uuid4()),
        text="Explain HDFS replication.",
        question_number=1,
    )
    vector = _make_vector(0.4)

    try:
        ensure_knowledge_collection(client)
        # question_embeddings should NOT be eagerly created
        names_before = {c.name for c in client.get_collections().collections}
        assert KNOWLEDGE_COLLECTION_NAME in names_before
        assert QUESTION_EMBEDDINGS_COLLECTION not in names_before

        with (
            patch("app.retrieval.question_embeddings.get_qdrant_client", return_value=client),
            patch("app.retrieval.question_embeddings.embed_text", return_value=vector),
        ):
            inserted = persist_question_embeddings([q_item], "big-data")
            assert inserted == 1
            assert persist_question_embeddings([q_item], "big-data") == 0

            names_after = {c.name for c in client.get_collections().collections}
            assert QUESTION_EMBEDDINGS_COLLECTION in names_after

            valid = get_valid_question_embeddings([q_item], "big-data")
            assert len(valid[q_item.id]) == KNOWLEDGE_VECTOR_SIZE
    finally:
        client.close()
