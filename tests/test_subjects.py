"""Tests for Dynamic Subject Backend (Phase 2)."""

from __future__ import annotations

import shutil
import sqlite3
from pathlib import Path
from unittest.mock import patch

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.db.database import Base
from app.db.models import (
    ChatSession,
    Material,
    Question,
    QuestionPaper,
    QuizQuestion,
    QuizSession,
    Subject,
)
from app.db.subject_repository import seed_default_subjects


# --------------------------------------------------
# 1. Default initialization & idempotency
# --------------------------------------------------

def test_default_subjects_seeded_with_exact_ids(client):
    response = client.get("/api/subjects")
    assert response.status_code == 200
    data = response.json()

    assert [(s["id"], s["numeric_id"], s["name"], s["short_name"]) for s in data] == [
        ("big-data", 1, "Big Data", "BD"),
        ("dbms", 2, "DBMS", "DB"),
        ("computer-networks", 3, "Computer Networks", "CN"),
        ("operating-systems", 4, "Operating Systems", "OS"),
    ]


def test_idempotent_startup_preserves_renames_and_archives(client, db_session_factory):
    # Rename big-data and archive dbms
    r1 = client.patch("/api/subjects/big-data", json={"name": "Big Data Systems"})
    assert r1.status_code == 200

    r2 = client.post("/api/subjects/dbms/archive")
    assert r2.status_code == 200

    # Simulate restart seeding
    db = db_session_factory()
    try:
        inserted = seed_default_subjects(db)
    finally:
        db.close()

    assert inserted == 0

    active = client.get("/api/subjects").json()
    active_ids = {s["id"]: s for s in active}
    assert "dbms" not in active_ids
    assert active_ids["big-data"]["name"] == "Big Data Systems"
    assert active_ids["big-data"]["numeric_id"] == 1


# --------------------------------------------------
# 2. Existing SQLite DB migration compatibility (isolated copy)
# --------------------------------------------------

def test_isolated_copy_of_existing_rag_db_migration(tmp_path):
    live_db = Path(__file__).resolve().parents[1] / "data" / "rag.db"
    if not live_db.exists():
        pytest.skip("data/rag.db not present")

    copy_db = tmp_path / "rag_copy.db"
    shutil.copy2(live_db, copy_db)

    # Record pre-migration row counts directly via sqlite3
    con = sqlite3.connect(copy_db)
    has_subjects = (
        con.execute(
            "SELECT name FROM sqlite_master WHERE type='table' AND name='subjects'"
        ).fetchone()
        is not None
    )
    pre_subjects = (
        con.execute("SELECT COUNT(*) FROM subjects").fetchone()[0]
        if has_subjects
        else 0
    )
    pre_counts = {
        table: con.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0]
        for table in ("chat_sessions", "materials", "question_papers", "questions", "quiz_sessions")
    }
    con.close()

    copy_engine = create_engine(
        f"sqlite:///{copy_db}",
        connect_args={"check_same_thread": False},
    )
    CopySession = sessionmaker(bind=copy_engine, autoflush=False, autocommit=False)
    try:
        Base.metadata.create_all(bind=copy_engine)
        db = CopySession()
        try:
            inserted = seed_default_subjects(db)
            expected_inserted = 0 if pre_subjects >= 4 else 4
            assert inserted == expected_inserted
            # Re-running must be a no-op
            assert seed_default_subjects(db) == 0
            subjects = db.query(Subject).order_by(Subject.numeric_id.asc()).all()
            assert [s.id for s in subjects] == [
                "big-data",
                "dbms",
                "computer-networks",
                "operating-systems",
            ]
        finally:
            db.close()
    finally:
        copy_engine.dispose()

    con = sqlite3.connect(copy_db)
    post_counts = {
        table: con.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0]
        for table in ("chat_sessions", "materials", "question_papers", "questions", "quiz_sessions")
    }
    con.close()
    assert post_counts == pre_counts


# --------------------------------------------------
# 3. Create, duplicate rejection, stable IDs, rename
# --------------------------------------------------

def test_create_subject_and_case_insensitive_duplicate_rejection(client):
    res = client.post("/api/subjects", json={"name": "Artificial Intelligence"})
    assert res.status_code == 201
    created = res.json()
    assert created["id"] == "artificial-intelligence"
    assert created["numeric_id"] == 5
    assert created["short_name"] == "AI"
    assert created["is_archived"] is False

    # Case-insensitive & whitespace duplicate rejected with 409
    dup = client.post("/api/subjects", json={"name": "  artificial   intelligence "})
    assert dup.status_code == 409

    # Duplicate against default subject rejected
    dup_default = client.post("/api/subjects", json={"name": "big data"})
    assert dup_default.status_code == 409


def test_rename_preserves_id_and_numeric_id(client):
    created = client.post("/api/subjects", json={"name": "Machine Learning"}).json()
    orig_id = created["id"]
    orig_num = created["numeric_id"]

    renamed = client.patch(
        f"/api/subjects/{orig_id}",
        json={"name": "Statistical Machine Learning", "short_name": "SML"},
    )
    assert renamed.status_code == 200
    body = renamed.json()
    assert body["id"] == orig_id
    assert body["numeric_id"] == orig_num
    assert body["name"] == "Statistical Machine Learning"
    assert body["short_name"] == "SML"

    # Renaming to another existing subject's name fails with 409
    conflict = client.patch(f"/api/subjects/{orig_id}", json={"name": "DBMS"})
    assert conflict.status_code == 409


def test_identifiers_never_reused_after_archive(client):
    s1 = client.post("/api/subjects", json={"name": "Robotics"}).json()
    assert s1["id"] == "robotics"
    assert s1["numeric_id"] == 5

    assert client.post("/api/subjects/robotics/archive").status_code == 200

    # Same name still blocked by unique normalized_name while archived
    assert client.post("/api/subjects", json={"name": "Robotics"}).status_code == 409

    # Different name gets numeric_id=6, never reusing 5
    s2 = client.post("/api/subjects", json={"name": "Compilers"}).json()
    assert s2["numeric_id"] == 6
    assert s2["id"] == "compilers"


# --------------------------------------------------
# 4. Archive, restore, cache invalidation, isolation
# --------------------------------------------------

def test_archive_restore_and_cross_module_restrictions(client, db_session_factory):
    new_subj = client.post("/api/subjects", json={"name": "Software Engineering"}).json()
    sid = new_subj["id"]

    # Seed one chat, material, paper, and quiz for this subject
    db = db_session_factory()
    try:
        chat = ChatSession(subject_id=sid, title="SE Chat")
        mat = Material(subject_id=sid, filename="se.pptx", display_name="se", file_type="pptx", status="indexed")
        paper = QuestionPaper(subject_id=sid, filename="se.pdf", display_name="se", file_type="pdf", status="indexed")
        quiz = QuizSession(subject_id=sid, num_questions=1, status="in_progress")
        db.add_all([chat, mat, paper, quiz])
        db.flush()
        qq = QuizQuestion(
            quiz_id=quiz.id,
            question_text="Q?",
            option_a="A",
            option_b="B",
            option_c="C",
            option_d="D",
            correct_option="A",
            explanation="E",
        )
        db.add(qq)
        db.commit()
        chat_id, mat_id, paper_id, quiz_id = chat.id, mat.id, paper.id, quiz.id
    finally:
        db.close()

    # Archive subject and verify RAG cache invalidation
    with patch("app.api.subjects._rag_pipeline") as mock_rag:
        arch = client.post(f"/api/subjects/{sid}/archive")
        assert arch.status_code == 200
        assert arch.json()["is_archived"] is True
        mock_rag.invalidate_cache.assert_called_once_with(sid)

    # Hidden from active list, visible in archived list
    assert all(s["id"] != sid for s in client.get("/api/subjects").json())
    assert any(s["id"] == sid for s in client.get("/api/subjects/archived").json())

    # All subject-scoped endpoints reject archived subject with 409
    for method, url, kwargs in [
        ("get", f"/api/subjects/{sid}", {}),
        ("get", f"/api/subjects/{sid}/dashboard", {}),
        ("patch", f"/api/subjects/{sid}", {"json": {"name": "New Name"}}),
        ("get", f"/api/subjects/{sid}/chats", {}),
        ("post", f"/api/subjects/{sid}/chats", {"json": {"title": "New"}}),
        ("get", f"/api/subjects/{sid}/materials", {}),
        ("get", f"/api/subjects/{sid}/question-papers", {}),
        ("get", f"/api/subjects/{sid}/questions", {}),
        ("get", f"/api/subjects/{sid}/repeated-questions", {}),
        ("post", f"/api/subjects/{sid}/quizzes", {"json": {"num_questions": 3}}),
    ]:
        resp = getattr(client, method)(url, **kwargs)
        assert resp.status_code == 409, f"Expected 409 for {method.upper()} {url}, got {resp.status_code}"

    # All resource-ID endpoints also block access/modification when subject is archived
    for method, url, kwargs in [
        ("get", f"/api/chats/{chat_id}", {}),
        ("delete", f"/api/chats/{chat_id}", {}),
        ("get", f"/api/chats/{chat_id}/messages", {}),
        ("post", f"/api/chats/{chat_id}/messages", {"json": {"content": "hi"}}),
        ("get", f"/api/materials/{mat_id}", {}),
        ("delete", f"/api/materials/{mat_id}", {}),
        ("get", f"/api/question-papers/{paper_id}", {}),
        ("get", f"/api/question-papers/{paper_id}/questions", {}),
        ("get", f"/api/question-papers/{paper_id}/overview", {}),
        ("delete", f"/api/question-papers/{paper_id}", {}),
        ("get", f"/api/quizzes/{quiz_id}", {}),
        ("post", f"/api/quizzes/{quiz_id}/submit", {"json": {"answers": []}}),
    ]:
        resp = getattr(client, method)(url, **kwargs)
        assert resp.status_code == 409, f"Expected 409 for {method.upper()} {url}, got {resp.status_code}"

    # Other active subjects remain unaffected (cross-subject isolation)
    assert client.get("/api/subjects/big-data/dashboard").status_code == 200
    assert client.get("/api/subjects/big-data/chats").status_code == 200

    # Restore subject -> all data and endpoints work again
    rest = client.post(f"/api/subjects/{sid}/restore")
    assert rest.status_code == 200
    assert rest.json()["is_archived"] is False
    assert client.get(f"/api/subjects/{sid}/dashboard").status_code == 200
    assert client.get(f"/api/chats/{chat_id}").status_code == 200
    assert client.get(f"/api/materials/{mat_id}").status_code == 200
    assert client.get(f"/api/question-papers/{paper_id}").status_code == 200
    assert client.get(f"/api/quizzes/{quiz_id}").status_code == 200


# --------------------------------------------------
# 5. Invalid subject rejection & response contracts
# --------------------------------------------------

def test_invalid_subject_returns_404_across_modules(client):
    for method, url, kwargs in [
        ("get", "/api/subjects/nonexistent", {}),
        ("get", "/api/subjects/nonexistent/dashboard", {}),
        ("get", "/api/subjects/nonexistent/chats", {}),
        ("post", "/api/subjects/nonexistent/chats", {"json": {"title": "Hi"}}),
        ("get", "/api/subjects/nonexistent/materials", {}),
        ("get", "/api/subjects/nonexistent/question-papers", {}),
        ("get", "/api/subjects/nonexistent/questions", {}),
        ("get", "/api/subjects/nonexistent/repeated-questions", {}),
        ("post", "/api/subjects/nonexistent/quizzes", {"json": {"num_questions": 3}}),
    ]:
        resp = getattr(client, method)(url, **kwargs)
        assert resp.status_code == 404, f"Expected 404 for {method.upper()} {url}, got {resp.status_code}"


def test_dashboard_response_contract_preserved(client):
    resp = client.get("/api/subjects/big-data/dashboard")
    assert resp.status_code == 200
    body = resp.json()
    assert set(body.keys()) == {"subject", "stats", "recent_chat", "frequently_asked"}
    assert body["subject"]["id"] == "big-data"
    assert body["subject"]["numeric_id"] == 1
    assert set(body["stats"].keys()) == {"materials", "questions", "quiz_score", "weak_topics"}
