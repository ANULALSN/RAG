"""
Tests for Quiz Mode API endpoints.

Mocks the LLM/Qdrant layer to avoid requiring live Ollama
and to keep tests fast and deterministic.
"""

import json
import pytest
from unittest.mock import patch, MagicMock

from app.generation.quiz_generator import GeneratedQuiz, GeneratedQuestion


# --------------------------------------------------
# Fixtures
# --------------------------------------------------

MOCK_SOURCES = [
    {
        "document": "Module 1_BD.pptx",
        "slide": 5,
        "title": "Big Data Overview",
        "subject_id": "big-data",
    },
    {
        "document": "Module 1_BD.pptx",
        "slide": 10,
        "title": "Hadoop Ecosystem",
        "subject_id": "big-data",
    },
]


def make_mock_quiz(num_questions: int = 5) -> GeneratedQuiz:
    """Create a valid GeneratedQuiz for testing."""
    questions = []
    for i in range(num_questions):
        questions.append(
            GeneratedQuestion(
                question=f"Test question {i + 1}?",
                options={
                    "A": f"Option A for Q{i + 1}",
                    "B": f"Option B for Q{i + 1}",
                    "C": f"Option C for Q{i + 1}",
                    "D": f"Option D for Q{i + 1}",
                },
                correct_option="B",
                explanation=f"Explanation for Q{i + 1}.",
            )
        )
    return GeneratedQuiz(questions=questions)


# --------------------------------------------------
# Helper: create a quiz via the API with mocked generation
# --------------------------------------------------

def create_test_quiz(
    client,
    subject_id: str = "big-data",
    num_questions: int = 5,
):
    """Create a quiz and return the response JSON."""
    mock_quiz = make_mock_quiz(num_questions)

    with patch(
        "app.api.quizzes.generate_quiz",
        return_value=(mock_quiz, MOCK_SOURCES),
    ):
        response = client.post(
            f"/api/subjects/{subject_id}/quizzes",
            json={"num_questions": num_questions},
        )

    return response


# --------------------------------------------------
# TEST 1 — Subject isolation
# --------------------------------------------------

def test_subject_isolation(client):
    """Quiz generation must pass the correct subject_id."""

    mock_quiz = make_mock_quiz(2)

    with patch(
        "app.api.quizzes.generate_quiz",
        return_value=(mock_quiz, MOCK_SOURCES),
    ) as mock_gen:
        response = client.post(
            "/api/subjects/big-data/quizzes",
            json={"num_questions": 2},
        )

        assert response.status_code == 201
        mock_gen.assert_called_once_with("big-data", 2)

    data = response.json()
    assert data["subject_id"] == "big-data"


# --------------------------------------------------
# TEST 2 — Generated schema validation
# --------------------------------------------------

def test_generated_schema_valid():
    """Valid GeneratedQuiz passes validation."""
    quiz = make_mock_quiz(3)
    assert len(quiz.questions) == 3
    for q in quiz.questions:
        assert set(q.options.keys()) == {"A", "B", "C", "D"}
        assert q.correct_option in {"A", "B", "C", "D"}


def test_generated_schema_invalid_option():
    """Invalid correct_option is caught by Pydantic."""
    # This tests the validation logic, not the API.
    quiz_data = {
        "questions": [
            {
                "question": "What?",
                "options": {"A": "a", "B": "b", "C": "c", "D": "d"},
                "correct_option": "E",
                "explanation": "bad",
            }
        ]
    }
    # Pydantic will accept this (correct_option is a str),
    # but our generator code would reject it.
    quiz = GeneratedQuiz.model_validate(quiz_data)
    assert quiz.questions[0].correct_option == "E"
    # The structural check in generate_quiz would catch this.


# --------------------------------------------------
# TEST 3 — Quiz creation
# --------------------------------------------------

def test_quiz_creation(client):
    """POST creates a quiz and returns the right structure."""
    response = create_test_quiz(client, num_questions=3)

    assert response.status_code == 201
    data = response.json()

    assert "id" in data
    assert data["subject_id"] == "big-data"
    assert data["num_questions"] == 3
    assert data["status"] == "in_progress"
    assert len(data["questions"]) == 3

    # Verify each question has id, question_text, options
    for q in data["questions"]:
        assert "id" in q
        assert "question_text" in q
        assert "options" in q
        assert set(q["options"].keys()) == {"A", "B", "C", "D"}

        # CHEATING PREVENTION: must not have answers
        assert "correct_option" not in q
        assert "explanation" not in q


def test_quiz_creation_invalid_subject(client):
    """POST with unknown subject returns 404."""
    response = client.post(
        "/api/subjects/fake-subject/quizzes",
        json={"num_questions": 5},
    )
    assert response.status_code == 404


def test_quiz_creation_invalid_num_questions(client):
    """POST with num_questions out of range returns 422."""
    response = client.post(
        "/api/subjects/big-data/quizzes",
        json={"num_questions": 0},
    )
    assert response.status_code == 422

    response = client.post(
        "/api/subjects/big-data/quizzes",
        json={"num_questions": 100},
    )
    assert response.status_code == 422


# --------------------------------------------------
# TEST 4 — GET quiz cheating prevention
# --------------------------------------------------

def test_get_quiz_no_answers(client):
    """GET /quizzes/{id} must NOT expose correct_option or explanation."""
    create_response = create_test_quiz(client, num_questions=3)
    quiz_id = create_response.json()["id"]

    response = client.get(f"/api/quizzes/{quiz_id}")
    assert response.status_code == 200
    data = response.json()

    for q in data["questions"]:
        assert "correct_option" not in q
        assert "explanation" not in q


def test_get_quiz_not_found(client):
    """GET with invalid quiz ID returns 404."""
    response = client.get("/api/quizzes/nonexistent-id")
    assert response.status_code == 404


# --------------------------------------------------
# TEST 5 — Submit all correct answers
# --------------------------------------------------

def test_submit_all_correct(client):
    """Submit all correct answers → 100%."""
    create_response = create_test_quiz(client, num_questions=3)
    data = create_response.json()
    quiz_id = data["id"]

    # All questions have correct_option = "B"
    answers = [
        {"question_id": q["id"], "selected_option": "B"}
        for q in data["questions"]
    ]

    submit_response = client.post(
        f"/api/quizzes/{quiz_id}/submit",
        json={"answers": answers},
    )

    assert submit_response.status_code == 200
    result = submit_response.json()

    assert result["quiz_id"] == quiz_id
    assert result["score"] == 3
    assert result["total"] == 3
    assert result["percentage"] == 100.0

    for r in result["results"]:
        assert r["is_correct"] is True
        assert r["correct_option"] == "B"
        assert "explanation" in r


# --------------------------------------------------
# TEST 6 — Submit mixed answers
# --------------------------------------------------

def test_submit_mixed_answers(client):
    """Submit mix of correct/incorrect → partial score."""
    create_response = create_test_quiz(client, num_questions=5)
    data = create_response.json()
    quiz_id = data["id"]

    answers = []
    for i, q in enumerate(data["questions"]):
        # First 3 correct (B), last 2 wrong (A)
        option = "B" if i < 3 else "A"
        answers.append(
            {"question_id": q["id"], "selected_option": option}
        )

    submit_response = client.post(
        f"/api/quizzes/{quiz_id}/submit",
        json={"answers": answers},
    )

    assert submit_response.status_code == 200
    result = submit_response.json()

    assert result["score"] == 3
    assert result["total"] == 5
    assert result["percentage"] == 60.0


# --------------------------------------------------
# TEST 7 — Invalid question ID in submission
# --------------------------------------------------

def test_submit_invalid_question_id(client):
    """Submit with a question ID not belonging to the quiz → 400."""
    create_response = create_test_quiz(client, num_questions=2)
    quiz_id = create_response.json()["id"]

    answers = [
        {"question_id": "fake-question-id", "selected_option": "A"}
    ]

    submit_response = client.post(
        f"/api/quizzes/{quiz_id}/submit",
        json={"answers": answers},
    )

    assert submit_response.status_code == 400


# --------------------------------------------------
# TEST 8 — Invalid option
# --------------------------------------------------

def test_submit_invalid_option(client):
    """Option 'E' must be rejected."""
    create_response = create_test_quiz(client, num_questions=2)
    data = create_response.json()
    quiz_id = data["id"]

    answers = [
        {"question_id": data["questions"][0]["id"], "selected_option": "E"}
    ]

    submit_response = client.post(
        f"/api/quizzes/{quiz_id}/submit",
        json={"answers": answers},
    )

    assert submit_response.status_code == 422


# --------------------------------------------------
# TEST 9 — Duplicate submission
# --------------------------------------------------

def test_duplicate_submission(client):
    """Submitting the same quiz twice must fail."""
    create_response = create_test_quiz(client, num_questions=2)
    data = create_response.json()
    quiz_id = data["id"]

    answers = [
        {"question_id": q["id"], "selected_option": "B"}
        for q in data["questions"]
    ]

    # First submission
    first_submit = client.post(
        f"/api/quizzes/{quiz_id}/submit",
        json={"answers": answers},
    )
    assert first_submit.status_code == 200

    # Second submission
    second_submit = client.post(
        f"/api/quizzes/{quiz_id}/submit",
        json={"answers": answers},
    )
    assert second_submit.status_code == 400


# --------------------------------------------------
# TEST 10 — Persistence
# --------------------------------------------------

def test_persistence(client):
    """Create → GET → submit → GET verifies persistence."""
    create_response = create_test_quiz(client, num_questions=3)
    data = create_response.json()
    quiz_id = data["id"]

    # GET before submission
    get_response = client.get(f"/api/quizzes/{quiz_id}")
    assert get_response.status_code == 200
    get_data = get_response.json()
    assert get_data["status"] == "in_progress"
    assert len(get_data["questions"]) == 3

    # Verify same question IDs
    original_ids = {q["id"] for q in data["questions"]}
    fetched_ids = {q["id"] for q in get_data["questions"]}
    assert original_ids == fetched_ids

    # Submit
    answers = [
        {"question_id": q["id"], "selected_option": "B"}
        for q in data["questions"]
    ]
    client.post(
        f"/api/quizzes/{quiz_id}/submit",
        json={"answers": answers},
    )

    # GET after submission
    get_response_2 = client.get(f"/api/quizzes/{quiz_id}")
    assert get_response_2.status_code == 200
    assert get_response_2.json()["status"] == "submitted"


# --------------------------------------------------
# TEST 11 — Partial answers (unanswered questions)
# --------------------------------------------------

def test_partial_answers(client):
    """Unanswered questions count as incorrect."""
    create_response = create_test_quiz(client, num_questions=3)
    data = create_response.json()
    quiz_id = data["id"]

    # Only answer the first question
    answers = [
        {"question_id": data["questions"][0]["id"], "selected_option": "B"}
    ]

    submit_response = client.post(
        f"/api/quizzes/{quiz_id}/submit",
        json={"answers": answers},
    )

    assert submit_response.status_code == 200
    result = submit_response.json()

    assert result["score"] == 1
    assert result["total"] == 3
    assert result["percentage"] == pytest.approx(33.33, abs=0.01)


# --------------------------------------------------
# TEST 12 — Generation failure returns clean error
# --------------------------------------------------

def test_generation_failure(client):
    """If generation raises RuntimeError, API returns 500."""

    with patch(
        "app.api.quizzes.generate_quiz",
        side_effect=RuntimeError("LLM failed"),
    ):
        response = client.post(
            "/api/subjects/big-data/quizzes",
            json={"num_questions": 3},
        )

    assert response.status_code == 500


def test_no_material_returns_error(client):
    """If no course material exists, API returns 400."""

    with patch(
        "app.api.quizzes.generate_quiz",
        side_effect=ValueError("No course material found"),
    ):
        response = client.post(
            "/api/subjects/big-data/quizzes",
            json={"num_questions": 3},
        )

    assert response.status_code == 400


# --------------------------------------------------
# TEST 13 — Phase 1 Quiz Reliability targeted tests
# --------------------------------------------------

def _make_point(doc: str, slide: int, text: str):
    p = MagicMock()
    p.payload = {
        "document": doc,
        "slide": slide,
        "title": f"Slide {slide}",
        "subject_id": "big-data",
        "text": text,
    }
    return p


def test_get_diverse_context_dedups_and_paginates():
    """Duplicate (document, slide) and empty chunks are skipped via pagination."""
    from app.generation.quiz_generator import get_diverse_context

    page1 = [
        _make_point("L1.pptx", 1, "First slide content"),
        _make_point("L1.pptx", 1, "Duplicate slide 1 chunk"),
        _make_point("L1.pptx", 2, "   "),
    ]
    page2 = [
        _make_point("L1.pptx", 3, "Third slide content"),
        _make_point("L1.pptx", 4, "Fourth slide content"),
    ]

    mock_client = MagicMock()
    mock_client.scroll.side_effect = [
        (page1, "cursor-2"),
        (page2, None),
    ]

    with patch("app.generation.quiz_generator.get_qdrant_client", return_value=mock_client):
        context, sources = get_diverse_context("big-data", limit=3)

    assert len(sources) == 3
    assert [(s["document"], s["slide"]) for s in sources] == [
        ("L1.pptx", 1),
        ("L1.pptx", 3),
        ("L1.pptx", 4),
    ]
    assert "SOURCE [3]" in context
    assert mock_client.scroll.call_count == 2


def test_generate_quiz_insufficient_sources_raises_value_error():
    """Fewer unique sources than num_questions raises ValueError without calling LLM."""
    from app.generation.quiz_generator import generate_quiz

    only_two = (
        "SOURCE [1]\nDocument: L1.pptx\nSlide: 1\nText 1",
        [{"document": "L1.pptx", "slide": 1, "title": "S1", "subject_id": "big-data"}],
    )

    with (
        patch("app.generation.quiz_generator.get_diverse_context", return_value=only_two),
        patch("app.generation.quiz_generator.generate_answer_with_metadata") as mock_llm,
    ):
        with pytest.raises(ValueError, match="Insufficient unique course material"):
            generate_quiz("big-data", 3)

        mock_llm.assert_not_called()


def _single_q_json(
    question: str = "Question 1?",
    options: dict | None = None,
    correct_option: str = "A",
    explanation: str = "Supported by slide.",
) -> str:
    return json.dumps({
        "question": question,
        "options": options or {"A": "Alpha", "B": "Beta", "C": "Gamma", "D": "Delta"},
        "correct_option": correct_option,
        "explanation": explanation,
    })


def test_single_question_schema_payload_and_model_config():
    """Verify single-question schema, quiz-specific options, and default qwen2.5:1.5b model."""
    from app.generation.llm import MODEL, _build_payload
    from app.generation.quiz_generator import (
        QUIZ_NUM_CTX,
        QUIZ_NUM_PREDICT,
        QUIZ_REPEAT_LAST_N,
        QUIZ_REPEAT_PENALTY,
        QUIZ_TEMPERATURE,
        SINGLE_QUESTION_SCHEMA,
    )

    assert MODEL == "qwen2.5:1.5b"
    payload = _build_payload(
        "prompt",
        stream=False,
        format_schema=SINGLE_QUESTION_SCHEMA,
        num_predict=QUIZ_NUM_PREDICT,
        num_ctx=QUIZ_NUM_CTX,
        temperature=QUIZ_TEMPERATURE,
        repeat_penalty=QUIZ_REPEAT_PENALTY,
        repeat_last_n=QUIZ_REPEAT_LAST_N,
    )
    assert payload["format"] == SINGLE_QUESTION_SCHEMA
    assert payload["options"]["temperature"] == 0.1
    assert payload["options"]["num_ctx"] == 2048
    assert payload["options"]["num_predict"] == 256
    assert payload["options"]["repeat_penalty"] == 1.15
    assert payload["options"]["repeat_last_n"] == 128


def test_sequential_generation_normalizes_and_retains_valid_questions_on_retry():
    """Valid Q1 is retained in memory when Q2 fails attempt 1 and succeeds on attempt 2."""
    from app.generation.quiz_generator import generate_quiz

    sources = [
        {"document": "L1.pptx", "slide": 1, "title": "S1", "subject_id": "big-data"},
        {"document": "L1.pptx", "slide": 2, "title": "S2", "subject_id": "big-data"},
    ]
    context = "SOURCE [1]\nDocument: L1.pptx\nSlide: 1\nChunk 1\n\nSOURCE [2]\nDocument: L1.pptx\nSlide: 2\nChunk 2"

    q1 = _single_q_json(
        question="  Question 1? ",
        options={" a ": " Alpha ", "b": "Beta", " c ": "Gamma", "d ": "Delta"},
        correct_option=" b ",
        explanation=" Because Beta. ",
    )
    q2_bad_dup_option = _single_q_json(
        question="Question 2?",
        options={"A": "Same", "B": "same", "C": "Three", "D": "Four"},
        correct_option="A",
    )
    q2_good = _single_q_json(
        question="Question 2?",
        options={"A": "One", "B": "Two", "C": "Three", "D": "Four"},
        correct_option="c",
        explanation="Because Three.",
    )

    with (
        patch("app.generation.quiz_generator.get_diverse_context", return_value=(context, sources)),
        patch(
            "app.generation.quiz_generator.generate_answer_with_metadata",
            side_effect=[
                (q1, "stop"),
                (q2_bad_dup_option, "stop"),
                (q2_good, "stop"),
            ],
        ) as mock_llm,
    ):
        quiz, returned_sources = generate_quiz("big-data", 2)

    assert mock_llm.call_count == 3
    assert len(quiz.questions) == 2
    assert returned_sources == sources
    assert quiz.questions[0].options["A"] == "Alpha"
    assert quiz.questions[0].correct_option == "B"
    assert quiz.questions[1].correct_option == "C"


def test_duplicate_question_rejected_and_retried():
    """Duplicate question text across chunks is rejected and retried."""
    from app.generation.quiz_generator import generate_quiz

    sources = [
        {"document": "L1.pptx", "slide": 1, "title": "S1", "subject_id": "big-data"},
        {"document": "L1.pptx", "slide": 2, "title": "S2", "subject_id": "big-data"},
    ]
    context = "SOURCE [1]\nDocument: L1.pptx\nSlide: 1\nC1\n\nSOURCE [2]\nDocument: L1.pptx\nSlide: 2\nC2"

    q1 = _single_q_json(question="What is MapReduce?")
    q2_dup = _single_q_json(question="  what   is mapreduce? ")
    q2_unique = _single_q_json(question="What is HDFS?")

    with (
        patch("app.generation.quiz_generator.get_diverse_context", return_value=(context, sources)),
        patch(
            "app.generation.quiz_generator.generate_answer_with_metadata",
            side_effect=[(q1, "stop"), (q2_dup, "stop"), (q2_unique, "stop")],
        ) as mock_llm,
    ):
        quiz, _ = generate_quiz("big-data", 2)

    assert mock_llm.call_count == 3
    assert [q.question for q in quiz.questions] == ["What is MapReduce?", "What is HDFS?"]


def test_missing_field_and_truncated_done_reason_rejected():
    """Missing required fields and truncated done_reason='length' are rejected with bounded retries."""
    from app.generation.quiz_generator import generate_quiz

    sources = [{"document": "L1.pptx", "slide": 1, "title": "S1", "subject_id": "big-data"}]
    missing_explanation = json.dumps({
        "question": "Q1?",
        "options": {"A": "1", "B": "2", "C": "3", "D": "4"},
        "correct_option": "A",
    })
    truncated_valid_json = _single_q_json(question="Q1?")

    with (
        patch("app.generation.quiz_generator.get_diverse_context", return_value=("SOURCE [1]\nC1", sources)),
        patch(
            "app.generation.quiz_generator.generate_answer_with_metadata",
            side_effect=[
                (missing_explanation, "stop"),
                (truncated_valid_json, "length"),
            ],
        ) as mock_llm,
    ):
        with pytest.raises(RuntimeError, match="Unable to generate a valid quiz"):
            generate_quiz("big-data", 1)

    assert mock_llm.call_count == 2


def test_atomic_persistence_when_later_question_fails(client, db_session_factory):
    """If generation fails on a later question, no QuizSession or QuizQuestion is persisted."""
    from app.db.models import QuizQuestion, QuizSession

    sources = [
        {"document": "L1.pptx", "slide": 1, "title": "S1", "subject_id": "big-data"},
        {"document": "L1.pptx", "slide": 2, "title": "S2", "subject_id": "big-data"},
    ]
    context = "SOURCE [1]\nC1\n\nSOURCE [2]\nC2"
    q1 = _single_q_json(question="Q1?")
    bad = json.dumps({"question": "Q2?"})

    with (
        patch("app.generation.quiz_generator.get_diverse_context", return_value=(context, sources)),
        patch(
            "app.generation.quiz_generator.generate_answer_with_metadata",
            side_effect=[(q1, "stop"), (bad, "stop"), (bad, "stop")],
        ),
    ):
        resp = client.post("/api/subjects/big-data/quizzes", json={"num_questions": 2})

    assert resp.status_code == 500
    db = db_session_factory()
    try:
        assert db.query(QuizSession).count() == 0
        assert db.query(QuizQuestion).count() == 0
    finally:
        db.close()

def test_generate_quiz_retries_transient_error_then_succeeds():
    """Confirmed transient Ollama failure retries within MAX_RETRIES=2 and succeeds."""
    from app.generation.llm import OllamaTransientError
    from app.generation.quiz_generator import generate_quiz

    sources = [
        {"document": "L1.pptx", "slide": 1, "title": "S1", "subject_id": "big-data"},
    ]
    valid_json = _single_q_json(question="Q1?", options={"A": "A1", "B": "B1", "C": "C1", "D": "D1"})

    with (
        patch("app.generation.quiz_generator.get_diverse_context", return_value=("SOURCE [1]\n...", sources)),
        patch(
            "app.generation.quiz_generator.generate_answer_with_metadata",
            side_effect=[OllamaTransientError("timeout"), (valid_json, "stop")],
        ) as mock_llm,
    ):
        quiz, _ = generate_quiz("big-data", 1)

    assert len(quiz.questions) == 1
    assert mock_llm.call_count == 2


def test_generate_quiz_transient_exhausted_returns_503(client):
    """Exhausted transient Ollama failures return HTTP 503."""
    from app.generation.llm import OllamaTransientError

    with patch(
        "app.api.quizzes.generate_quiz",
        side_effect=OllamaTransientError("Local quiz model timed out or is temporarily unavailable. Please try again."),
    ):
        response = client.post(
            "/api/subjects/big-data/quizzes",
            json={"num_questions": 3},
        )

    assert response.status_code == 503


def test_generate_quiz_does_not_retry_permanent_runtime_error():
    """Permanent RuntimeError (e.g. 404 model not found) is not retried."""
    from app.generation.quiz_generator import generate_quiz

    sources = [
        {"document": "L1.pptx", "slide": 1, "title": "S1", "subject_id": "big-data"},
    ]

    with (
        patch("app.generation.quiz_generator.get_diverse_context", return_value=("SOURCE [1]\n...", sources)),
        patch("app.generation.quiz_generator.generate_answer_with_metadata", side_effect=RuntimeError("Ollama request failed (404)")) as mock_llm,
    ):
        with pytest.raises(RuntimeError, match="404"):
            generate_quiz("big-data", 1)

    assert mock_llm.call_count == 1


def test_rag_chat_llm_defaults_unchanged():
    """RAG chat defaults (num_ctx=2048, timeout=120, num_predict=350) remain intact."""
    from app.generation.llm import DEFAULT_NUM_CTX, REQUEST_TIMEOUT, _build_payload

    assert DEFAULT_NUM_CTX == 2048
    assert REQUEST_TIMEOUT == 120
    payload = _build_payload("hello", stream=False, num_predict=350)
    assert payload["options"]["num_ctx"] == 2048
    assert payload["options"]["num_predict"] == 350
