from __future__ import annotations

from types import SimpleNamespace
from unittest import TestCase
from unittest.mock import patch
from uuid import uuid4

from qdrant_client.models import Distance, VectorParams

from app.analysis.question_repetition import find_subject_repeated_questions
from app.retrieval.embeddings import EMBED_MODEL
from app.retrieval.question_embeddings import (
    MissingQuestionEmbeddingsError,
    QUESTION_EMBEDDINGS_COLLECTION,
    get_valid_question_embeddings,
    persist_question_embeddings,
)


class FakeQdrantClient:
    def __init__(self):
        self.created = False
        self.points = {}
        self.upsert_calls = 0
        self.size = None

    def get_collections(self):
        collections = [SimpleNamespace(name=QUESTION_EMBEDDINGS_COLLECTION)] if self.created else []
        return SimpleNamespace(collections=collections)

    def create_collection(self, collection_name, vectors_config):
        self.created = True
        self.size = vectors_config.size

    def get_collection(self, collection_name):
        return SimpleNamespace(
            config=SimpleNamespace(
                params=SimpleNamespace(
                    vectors=VectorParams(size=self.size, distance=Distance.COSINE),
                ),
            ),
        )

    def retrieve(self, collection_name, ids, with_payload, with_vectors):
        return [self.points[point_id] for point_id in ids if point_id in self.points]

    def upsert(self, collection_name, points, wait):
        self.upsert_calls += 1
        for point in points:
            self.points[str(point.id)] = SimpleNamespace(
                payload=point.payload,
                vector=point.vector,
            )


def question(text="Explain MapReduce"):
    return SimpleNamespace(
        id=str(uuid4()),
        question_paper_id=str(uuid4()),
        text=text,
        question_number=1,
    )


class QuestionEmbeddingPersistenceTests(TestCase):
    def setUp(self):
        self.client = FakeQdrantClient()
        self.client_patch = patch(
            "app.retrieval.question_embeddings.get_qdrant_client",
            return_value=self.client,
        )
        self.embed_patch = patch(
            "app.retrieval.question_embeddings.embed_text",
            return_value=[0.1, 0.2, 0.3],
        )
        self.client_patch.start()
        self.embed = self.embed_patch.start()
        self.addCleanup(self.client_patch.stop)
        self.addCleanup(self.embed_patch.stop)

    def test_persistence_is_idempotent_and_retrievable(self):
        item = question()
        self.assertEqual(persist_question_embeddings([item], "big-data"), 1)
        self.assertEqual(persist_question_embeddings([item], "big-data"), 0)
        self.assertEqual(self.embed.call_count, 1)
        self.assertEqual(self.client.upsert_calls, 1)
        self.assertEqual(
            get_valid_question_embeddings([item], "big-data")[item.id],
            [0.1, 0.2, 0.3],
        )

    def test_text_and_model_mismatches_are_rejected(self):
        item = question()
        persist_question_embeddings([item], "big-data")
        changed = SimpleNamespace(**{**item.__dict__, "text": "Changed text"})
        with self.assertRaises(MissingQuestionEmbeddingsError):
            get_valid_question_embeddings([changed], "big-data")

        point = self.client.points[item.id]
        point.payload["embedding_model"] = f"{EMBED_MODEL}-other"
        with self.assertRaises(MissingQuestionEmbeddingsError):
            get_valid_question_embeddings([item], "big-data")


class RepeatedQuestionStoredEmbeddingTests(TestCase):
    def test_subject_analysis_loads_each_paper_once_and_uses_stored_vectors(self):
        papers = [
            SimpleNamespace(id="paper-a", display_name="A", exam_session="APRIL 2022"),
            SimpleNamespace(id="paper-b", display_name="B", exam_session="APRIL 2024"),
            SimpleNamespace(id="paper-c", display_name="C", exam_session="APRIL 2025"),
        ]
        questions = {
            paper.id: [
                SimpleNamespace(
                    id=str(uuid4()), question_number=1, text="Explain MapReduce",
                ),
            ]
            for paper in papers
        }
        vectors = {
            item.id: [1.0, 0.0]
            for paper_questions in questions.values()
            for item in paper_questions
        }

        with patch("app.analysis.question_repetition.list_indexed_question_papers", return_value=papers), patch(
            "app.analysis.question_repetition.list_questions",
            side_effect=lambda _db, paper_id: questions[paper_id],
        ) as list_questions, patch(
            "app.analysis.question_repetition.get_valid_question_embeddings",
            return_value=vectors,
        ) as get_vectors:
            results = find_subject_repeated_questions(object(), "big-data")

        self.assertEqual(list_questions.call_count, 3)
        get_vectors.assert_called_once()
        self.assertEqual(len(results), 3)