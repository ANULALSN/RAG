"""Shared pytest fixtures for isolated DB and mocked Qdrant client."""

from __future__ import annotations

from unittest.mock import MagicMock

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

# Prevent Qdrant DB lock during global RAGPipeline initialization
import app.retrieval.qdrant_store

app.retrieval.qdrant_store.get_qdrant_client = MagicMock()

from app.api.main import app  # noqa: E402
from app.db.database import Base, get_db  # noqa: E402
from app.db.subject_repository import seed_default_subjects  # noqa: E402


@pytest.fixture
def db_session_factory(tmp_path):
    """Create an isolated SQLite test database in tmp_path and dispose on teardown."""
    db_path = tmp_path / "test.db"
    engine = create_engine(
        f"sqlite:///{db_path}",
        connect_args={"check_same_thread": False},
    )
    SessionLocal = sessionmaker(
        bind=engine,
        autoflush=False,
        autocommit=False,
    )

    def override_get_db():
        db = SessionLocal()
        try:
            yield db
        finally:
            db.close()

    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        seed_default_subjects(db)
    finally:
        db.close()

    app.dependency_overrides[get_db] = override_get_db
    try:
        yield SessionLocal
    finally:
        app.dependency_overrides.pop(get_db, None)
        Base.metadata.drop_all(bind=engine)
        engine.dispose()


@pytest.fixture
def client(db_session_factory):
    """FastAPI TestClient wired to the isolated tmp_path database."""
    return TestClient(app)
