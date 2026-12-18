"""Tests for single-origin routing separation (/api vs SPA fallback)."""

from __future__ import annotations

from unittest.mock import patch

from fastapi import FastAPI
from fastapi.testclient import TestClient
import pytest

from app.api.main import api_router, mount_frontend
from app.db.database import get_db


@pytest.fixture
def single_origin_client(tmp_path, db_session_factory):
    dist = tmp_path / "dist"
    assets = dist / "assets"
    assets.mkdir(parents=True)
    (dist / "index.html").write_text(
        "<!doctype html><html><body><div id='root'>subZero SPA</div></body></html>",
        encoding="utf-8",
    )
    (assets / "app.js").write_text("console.log('subzero');", encoding="utf-8")

    def override_get_db():
        db = db_session_factory()
        try:
            yield db
        finally:
            db.close()

    spa_app = FastAPI()
    spa_app.include_router(api_router)
    spa_app.dependency_overrides[get_db] = override_get_db
    mount_frontend(spa_app, dist)

    try:
        yield TestClient(spa_app)
    finally:
        spa_app.dependency_overrides.clear()


def test_health_endpoints_compatible(client):
    r1 = client.get("/health")
    r2 = client.get("/api/health")
    assert r1.status_code == 200
    assert r1.json() == {"status": "ok"}
    assert r2.status_code == 200
    assert r2.json() == {"status": "ok"}


def test_ask_endpoints_compatible(client):
    mock_result = {
        "answer": "Test answer",
        "abstained": False,
        "best_score": 0.9,
        "sources": [],
    }
    with patch("app.api.main.rag.ask", return_value=mock_result):
        r_api = client.post("/api/ask", json={"question": "What is MapReduce?"})
        r_legacy = client.post("/ask", json={"question": "What is MapReduce?"})

    assert r_api.status_code == 200
    assert r_api.json()["answer"] == "Test answer"
    assert r_legacy.status_code == 200
    assert r_legacy.json()["answer"] == "Test answer"


def test_single_origin_spa_routes_return_html(single_origin_client):
    for path in [
        "/",
        "/subjects/1",
        "/subjects/big-data",
        "/subjects/big-data/chat",
        "/subjects/big-data/knowledge",
        "/subjects/big-data/question-papers/paper-1",
        "/subjects/big-data/quiz",
    ]:
        resp = single_origin_client.get(path)
        assert resp.status_code == 200, f"Expected 200 for {path}, got {resp.status_code}"
        assert "text/html" in resp.headers["content-type"]
        assert "subZero SPA" in resp.text


def test_single_origin_assets_served(single_origin_client):
    resp = single_origin_client.get("/assets/app.js")
    assert resp.status_code == 200
    assert "console.log('subzero');" in resp.text


def test_single_origin_api_routes_return_json(single_origin_client):
    r_list = single_origin_client.get("/api/subjects")
    assert r_list.status_code == 200
    assert isinstance(r_list.json(), list)
    assert len(r_list.json()) == 4

    r_one = single_origin_client.get("/api/subjects/big-data")
    assert r_one.status_code == 200
    assert r_one.json()["id"] == "big-data"


def test_unknown_api_routes_never_return_html(single_origin_client):
    for path in ["/api", "/api/", "/api/nonexistent", "/api/subjects/nonexistent"]:
        resp = single_origin_client.get(path)
        assert resp.status_code == 404, f"Expected 404 for {path}, got {resp.status_code}"
        assert "application/json" in resp.headers["content-type"]
        assert "subZero SPA" not in resp.text

    post_resp = single_origin_client.post("/api/nonexistent", json={})
    assert post_resp.status_code in (404, 405)
    assert "application/json" in post_resp.headers["content-type"]
    assert "subZero SPA" not in post_resp.text
