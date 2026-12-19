from collections.abc import Iterator

from qdrant_client.models import FieldCondition, Filter, MatchValue

from app.generation.context_builder import build_context
from app.generation.llm import generate_answer, stream_answer
from app.retrieval.embeddings import embed_text
from app.retrieval.qdrant_store import (
    ensure_knowledge_collection,
    get_qdrant_client,
)

COLLECTION_NAME = "msc_knowledge"

RELEVANCE_THRESHOLD = 0.70
MAX_CONTEXT_RESULTS = 2

ABSTENTION_MESSAGE = (
    "I don't have enough information in the provided course material."
)


class RAGPipeline:

    def __init__(self):
        self.client = get_qdrant_client()
        ensure_knowledge_collection(self.client)
        self._cache: dict[tuple[str | None, str], dict] = {}

    def invalidate_cache(self, subject_id: str | None = None) -> None:
        """Clear cached answers for a subject (or all subjects)."""
        if subject_id is None:
            self._cache.clear()
            return
        keys_to_remove = [k for k in self._cache if k[0] == subject_id]
        for key in keys_to_remove:
            del self._cache[key]

    @staticmethod
    def _cache_key(subject_id: str | None, question: str) -> tuple[str | None, str]:
        return (subject_id, " ".join(question.lower().split()))

    def _prepare(
        self,
        question: str,
        subject_id: str | None = None,
    ) -> dict:
        """Embed, retrieve, apply relevance gate, and build prompt."""
        query_vector = embed_text(question)

        query_filter = None
        if subject_id:
            query_filter = Filter(
                must=[
                    FieldCondition(
                        key="subject_id",
                        match=MatchValue(value=subject_id),
                    )
                ]
            )

        results = self.client.query_points(
            collection_name=COLLECTION_NAME,
            query=query_vector,
            query_filter=query_filter,
            limit=5,
        ).points

        best_score = results[0].score if results else 0.0

        if best_score < RELEVANCE_THRESHOLD:
            return {
                "abstained": True,
                "best_score": best_score,
                "sources": [],
                "prompt": None,
            }

        relevant_results = [
            result
            for result in results
            if result.score >= RELEVANCE_THRESHOLD
        ][:MAX_CONTEXT_RESULTS]

        context, sources = build_context(relevant_results)

        prompt = f"""
You are an academic assistant answering questions
from a course.

Use ONLY the information contained in the
course material.

STRICT RULES:

1. Answer ONLY the question asked.
2. Use only information explicitly supported
   by the course material.
3. Do NOT use outside knowledge.
4. Do NOT introduce information from related topics.
5. Do NOT repeat information.
6. Give the shortest complete answer possible.
7. Keep the answer academically clear.
8. If the course material does not contain enough
   information, reply exactly:

I don't have enough information in the provided course material.

QUESTION:
{question}

COURSE MATERIAL:
{context}

ANSWER:
"""
        return {
            "abstained": False,
            "best_score": best_score,
            "sources": sources,
            "prompt": prompt,
        }

    def ask(
        self,
        question: str,
        subject_id: str | None = None,
    ) -> dict:
        """Run the complete RAG pipeline (with exact-query caching)."""
        key = self._cache_key(subject_id, question)
        if key in self._cache:
            return self._cache[key]

        prep = self._prepare(question, subject_id=subject_id)

        if prep["abstained"]:
            result = {
                "answer": ABSTENTION_MESSAGE,
                "abstained": True,
                "best_score": prep["best_score"],
                "sources": [],
            }
            self._cache[key] = result
            return result

        answer = generate_answer(prep["prompt"], num_predict=350)
        result = {
            "answer": answer,
            "abstained": False,
            "best_score": prep["best_score"],
            "sources": prep["sources"],
        }
        self._cache[key] = result
        return result

    def ask_stream(
        self,
        question: str,
        subject_id: str | None = None,
    ) -> Iterator[dict]:
        """Yield metadata, token chunks, and final completion payload."""
        key = self._cache_key(subject_id, question)
        if key in self._cache:
            cached = self._cache[key]
            yield {
                "type": "meta",
                "abstained": cached["abstained"],
                "best_score": cached["best_score"],
                "sources": cached["sources"],
            }
            yield {"type": "token", "text": cached["answer"]}
            yield {"type": "done", "result": cached}
            return

        prep = self._prepare(question, subject_id=subject_id)

        yield {
            "type": "meta",
            "abstained": prep["abstained"],
            "best_score": prep["best_score"],
            "sources": prep["sources"],
        }

        if prep["abstained"]:
            result = {
                "answer": ABSTENTION_MESSAGE,
                "abstained": True,
                "best_score": prep["best_score"],
                "sources": [],
            }
            self._cache[key] = result
            yield {"type": "token", "text": ABSTENTION_MESSAGE}
            yield {"type": "done", "result": result}
            return

        chunks: list[str] = []
        for token in stream_answer(prep["prompt"], num_predict=350):
            chunks.append(token)
            yield {"type": "token", "text": token}

        full_answer = "".join(chunks).strip()
        result = {
            "answer": full_answer,
            "abstained": False,
            "best_score": prep["best_score"],
            "sources": prep["sources"],
        }
        self._cache[key] = result
        yield {"type": "done", "result": result}

    def close(self):
        self.client.close()
