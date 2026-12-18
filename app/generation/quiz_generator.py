import json
import logging
import re
import time

from pydantic import BaseModel, ValidationError
from qdrant_client.models import FieldCondition, Filter, MatchValue

from app.generation.llm import OllamaTransientError, generate_answer_with_metadata
from app.retrieval.qdrant_store import get_qdrant_client

logger = logging.getLogger(__name__)


# --------------------------------------------------
# Pydantic & Ollama JSON schemas
# --------------------------------------------------

class GeneratedQuestion(BaseModel):
    question: str
    options: dict[str, str]
    correct_option: str
    explanation: str


class GeneratedQuiz(BaseModel):
    questions: list[GeneratedQuestion]


SINGLE_QUESTION_SCHEMA: dict = {
    "type": "object",
    "properties": {
        "question": {"type": "string"},
        "options": {
            "type": "object",
            "properties": {
                "A": {"type": "string"},
                "B": {"type": "string"},
                "C": {"type": "string"},
                "D": {"type": "string"},
            },
            "required": ["A", "B", "C", "D"],
            "additionalProperties": False,
        },
        "correct_option": {
            "type": "string",
            "enum": ["A", "B", "C", "D"],
        },
        "explanation": {"type": "string"},
    },
    "required": ["question", "options", "correct_option", "explanation"],
    "additionalProperties": False,
}


MAX_ATTEMPTS_PER_QUESTION = 2
QUIZ_TIMEOUT = 120
QUIZ_TOTAL_BUDGET_SECONDS = 480
QUIZ_TEMPERATURE = 0.1
QUIZ_NUM_CTX = 2048
QUIZ_NUM_PREDICT = 256
QUIZ_REPEAT_PENALTY = 1.15
QUIZ_REPEAT_LAST_N = 128

COLLECTION_NAME = "msc_knowledge"
MAX_SCROLL_PAGES = 5
MIN_SCROLL_BATCH = 20


# --------------------------------------------------
# Retrieval
# --------------------------------------------------

def get_diverse_context(
    subject_id: str,
    limit: int = 15,
) -> tuple[str, list[dict]]:
    """
    Retrieve course-material chunks for a subject from Qdrant.

    Uses bounded paginated scroll to collect up to `limit` unique
    (document, slide) non-empty chunks filtered by subject_id.
    """

    client = get_qdrant_client()

    q_filter = Filter(
        must=[
            FieldCondition(
                key="subject_id",
                match=MatchValue(value=subject_id),
            ),
        ]
    )

    sections: list[str] = []
    sources: list[dict] = []
    seen_slides: set[tuple] = set()

    batch_size = max(limit * 3, MIN_SCROLL_BATCH)
    next_offset = None

    for _ in range(MAX_SCROLL_PAGES):
        results, next_offset = client.scroll(
            collection_name=COLLECTION_NAME,
            scroll_filter=q_filter,
            limit=batch_size,
            offset=next_offset,
            with_payload=True,
        )

        for point in results:
            payload = point.payload or {}

            text = (payload.get("text") or "").strip()
            if not text:
                continue

            # Deduplicate by (document, slide) to keep context diverse.
            doc = payload.get("document", "Unknown")
            slide = payload.get("slide", "Unknown")
            key = (doc, slide)

            if key in seen_slides:
                continue
            seen_slides.add(key)

            idx = len(sections) + 1

            source = {
                "document": doc,
                "slide": slide,
                "title": payload.get("title", ""),
                "subject_id": payload.get("subject_id", subject_id),
            }
            sources.append(source)

            sections.append(
                f"SOURCE [{idx}]\n"
                f"Document: {source['document']}\n"
                f"Slide: {source['slide']}\n"
                f"{text}"
            )

            if len(sections) >= limit:
                break

        if len(sections) >= limit or next_offset is None:
            break

    context = "\n\n".join(sections)
    return context, sources


def _split_context_chunks(context: str, sources: list[dict]) -> list[tuple[str, dict]]:
    """Pair each retrieved SOURCE block with its corresponding source metadata."""
    blocks = [
        block.strip()
        for block in re.split(r"\n\n(?=SOURCE \[\d+\])", context.strip())
        if block.strip()
    ]
    if len(blocks) == len(sources):
        return list(zip(blocks, sources))
    return [(context.strip(), src) for src in sources]


def _build_single_question_prompt(
    chunk_text: str,
    prior_questions: list[str],
) -> str:
    avoid_block = ""
    if prior_questions:
        listed = "\n".join(f"- {q}" for q in prior_questions)
        avoid_block = (
            "\nDo NOT repeat or paraphrase any of these already-generated questions:\n"
            f"{listed}\n"
        )

    return (
        "You are an academic assistant generating one multiple-choice question "
        "for an MSc course.\n"
        "Use ONLY the course material below. Do NOT use outside knowledge.\n\n"
        "RULES:\n"
        "1. Write 1 clear question answerable strictly from the supplied material.\n"
        "2. Provide exactly 4 distinct options labeled A, B, C, and D.\n"
        '3. Do NOT use "all of the above" or "none of the above".\n'
        "4. Set correct_option to A, B, C, or D.\n"
        "5. Write a concise explanation of approximately 15 words grounded in the material.\n"
        "6. Output valid JSON matching the required schema and nothing else.\n"
        f"{avoid_block}\n"
        "COURSE MATERIAL:\n"
        f"{chunk_text}\n"
    )


def _strip_code_fences(raw_text: str) -> str:
    text = raw_text.strip()
    if text.startswith("```json"):
        text = text[7:]
    elif text.startswith("```"):
        text = text[3:]
    if text.endswith("```"):
        text = text[:-3]
    return text.strip()


def _normalize_and_validate_question(
    raw_text: str,
    done_reason: str | None,
    seen_questions: set[str],
) -> GeneratedQuestion:
    if done_reason is not None and done_reason != "stop":
        raise ValueError(f"Incomplete generation (done_reason={done_reason})")

    cleaned = _strip_code_fences(raw_text)
    if not cleaned:
        raise ValueError("Empty model response.")

    data = json.loads(cleaned)
    question = GeneratedQuestion.model_validate(data)

    question.question = question.question.strip()
    question.explanation = question.explanation.strip()
    if not question.question or not question.explanation:
        raise ValueError("Question text and explanation must be non-empty.")

    normalized_key = " ".join(question.question.lower().split())
    if normalized_key in seen_questions:
        raise ValueError("Duplicate question generated.")

    normalized_options: dict[str, str] = {}
    for raw_key, raw_val in question.options.items():
        norm_key = str(raw_key).strip().upper()
        norm_val = str(raw_val).strip()
        if norm_key in normalized_options:
            raise ValueError(f"Duplicate option key after normalization: {norm_key}")
        normalized_options[norm_key] = norm_val

    if set(normalized_options.keys()) != {"A", "B", "C", "D"}:
        raise ValueError("Each question must have exactly keys A, B, C, D")

    if any(not val for val in normalized_options.values()):
        raise ValueError("All four options must be non-empty.")

    if len({val.lower() for val in normalized_options.values()}) != 4:
        raise ValueError("All four options must be distinct.")

    question.options = normalized_options
    question.correct_option = question.correct_option.strip().upper()
    if question.correct_option not in {"A", "B", "C", "D"}:
        raise ValueError(f"Invalid correct_option: {question.correct_option}")

    return question


# --------------------------------------------------
# Generation
# --------------------------------------------------

def generate_quiz(
    subject_id: str,
    num_questions: int,
) -> tuple[GeneratedQuiz, list[dict]]:
    """
    Generate an MCQ quiz sequentially, one schema-constrained question at a time.

    Returns (validated quiz, per-question source metadata list).
    Raises ValueError if insufficient material exists.
    Raises OllamaTransientError if Ollama is unavailable or times out.
    Raises RuntimeError if bounded retries or total budget are exhausted.
    """

    context, sources = get_diverse_context(
        subject_id,
        limit=num_questions,
    )

    logger.info(
        "Quiz generation requested: subject_id=%s requested=%d unique_sources=%d",
        subject_id,
        num_questions,
        len(sources),
    )

    if not context or not sources:
        raise ValueError(
            f"No course material found for subject: {subject_id}"
        )

    if len(sources) < num_questions:
        raise ValueError(
            f"Insufficient unique course material to generate {num_questions} questions "
            f"(found {len(sources)} unique slide sources)."
        )

    chunks = _split_context_chunks(context, sources)[:num_questions]
    valid_questions: list[GeneratedQuestion] = []
    valid_sources: list[dict] = []
    seen_questions: set[str] = set()
    total_start = time.monotonic()

    for q_idx, (chunk_text, source_meta) in enumerate(chunks, start=1):
        last_error: Exception | None = None
        question_accepted = False

        for attempt in range(1, MAX_ATTEMPTS_PER_QUESTION + 1):
            elapsed_total = time.monotonic() - total_start
            if elapsed_total >= QUIZ_TOTAL_BUDGET_SECONDS:
                raise RuntimeError(
                    "Quiz generation exceeded the overall time budget before completing all questions."
                )

            attempt_start = time.monotonic()
            prompt = _build_single_question_prompt(
                chunk_text,
                [q.question for q in valid_questions],
            )
            logger.info(
                "Generating question %d/%d (attempt %d/%d): subject_id=%s doc=%s slide=%s",
                q_idx,
                num_questions,
                attempt,
                MAX_ATTEMPTS_PER_QUESTION,
                subject_id,
                source_meta.get("document"),
                source_meta.get("slide"),
            )

            try:
                raw_response, done_reason = generate_answer_with_metadata(
                    prompt,
                    timeout=QUIZ_TIMEOUT,
                    format_schema=SINGLE_QUESTION_SCHEMA,
                    num_predict=QUIZ_NUM_PREDICT,
                    num_ctx=QUIZ_NUM_CTX,
                    temperature=QUIZ_TEMPERATURE,
                    repeat_penalty=QUIZ_REPEAT_PENALTY,
                    repeat_last_n=QUIZ_REPEAT_LAST_N,
                )

                validated = _normalize_and_validate_question(
                    raw_response,
                    done_reason,
                    seen_questions,
                )
                seen_questions.add(" ".join(validated.question.lower().split()))
                valid_questions.append(validated)
                valid_sources.append(source_meta)
                question_accepted = True

                logger.info(
                    "Question %d/%d accepted: attempt=%d duration=%.2fs done_reason=%s",
                    q_idx,
                    num_questions,
                    attempt,
                    time.monotonic() - attempt_start,
                    done_reason,
                )
                break

            except OllamaTransientError as exc:
                last_error = exc
                logger.warning(
                    "Question %d/%d transient failure (attempt %d/%d, %.2fs): %s",
                    q_idx,
                    num_questions,
                    attempt,
                    MAX_ATTEMPTS_PER_QUESTION,
                    time.monotonic() - attempt_start,
                    exc,
                )
            except (json.JSONDecodeError, ValidationError, ValueError) as exc:
                last_error = exc
                logger.warning(
                    "Question %d/%d validation failure (attempt %d/%d, %.2fs): %s",
                    q_idx,
                    num_questions,
                    attempt,
                    MAX_ATTEMPTS_PER_QUESTION,
                    time.monotonic() - attempt_start,
                    exc,
                )

        if not question_accepted:
            total_elapsed = time.monotonic() - total_start
            logger.error(
                "Quiz generation aborted at question %d/%d: subject_id=%s valid_so_far=%d total_duration=%.2fs error=%s",
                q_idx,
                num_questions,
                subject_id,
                len(valid_questions),
                total_elapsed,
                last_error,
            )
            if isinstance(last_error, OllamaTransientError):
                raise OllamaTransientError(
                    "Local quiz model timed out or is temporarily unavailable. Please try again."
                ) from last_error
            raise RuntimeError(
                "Unable to generate a valid quiz from the available "
                "course material after retries."
            ) from last_error

    total_elapsed = time.monotonic() - total_start
    logger.info(
        "Quiz generation succeeded: subject_id=%s questions=%d total_duration=%.2fs",
        subject_id,
        len(valid_questions),
        total_elapsed,
    )
    return GeneratedQuiz(questions=valid_questions), valid_sources
