import json

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.db.database import get_db
from app.api.schemas import (
    QuizCreateRequest,
    QuizSessionResponse,
    QuizQuestionResponse,
    QuizSubmitRequest,
    QuizSubmitResponse,
    QuizSubmitResult,
)
from app.generation.llm import OllamaTransientError
from app.generation.quiz_generator import generate_quiz
from app.db.quiz_repository import (
    create_quiz_session,
    get_quiz_session,
    get_quiz_questions,
    submit_quiz,
)
from app.db.models import QuizQuestion
from app.api.subjects import require_active_subject


router = APIRouter(tags=["Quizzes"])


# --------------------------------------------------
# POST /subjects/{subject_id}/quizzes
# --------------------------------------------------

@router.post(
    "/subjects/{subject_id}/quizzes",
    response_model=QuizSessionResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_quiz(
    subject_id: str,
    request: QuizCreateRequest,
    db: Session = Depends(get_db),
):

    require_active_subject(db, subject_id)

    try:
        generated_quiz, sources = generate_quiz(
            subject_id, request.num_questions,
        )
    except ValueError as e:
        raise HTTPException(
            status_code=400,
            detail=str(e),
        )
    except OllamaTransientError as e:
        raise HTTPException(
            status_code=503,
            detail=str(e),
        )
    except RuntimeError as e:
        raise HTTPException(
            status_code=500,
            detail=str(e),
        )

    # Persist quiz only after successful generation.
    try:
        session = create_quiz_session(
            db, subject_id, request.num_questions,
        )

        db_questions = []

        for idx, q in enumerate(generated_quiz.questions):
            q_source = sources[idx] if idx < len(sources) else None
            db_q = QuizQuestion(
                quiz_id=session.id,
                question_text=q.question,
                option_a=q.options.get("A", ""),
                option_b=q.options.get("B", ""),
                option_c=q.options.get("C", ""),
                option_d=q.options.get("D", ""),
                correct_option=q.correct_option,
                explanation=q.explanation,
                source_metadata=json.dumps([q_source] if q_source else []),
            )
            db.add(db_q)
            db_questions.append(db_q)

        db.commit()
        db.refresh(session)

    except Exception:
        db.rollback()
        raise HTTPException(
            status_code=500,
            detail="Database error during quiz creation.",
        )

    # Build response — correct_option and explanation are excluded.
    response_questions = [
        QuizQuestionResponse(
            id=q.id,
            question_text=q.question_text,
            options={
                "A": q.option_a,
                "B": q.option_b,
                "C": q.option_c,
                "D": q.option_d,
            },
        )
        for q in db_questions
    ]

    return QuizSessionResponse(
        id=session.id,
        subject_id=session.subject_id,
        num_questions=session.num_questions,
        status=session.status,
        questions=response_questions,
    )


# --------------------------------------------------
# GET /quizzes/{quiz_id}
# --------------------------------------------------

@router.get(
    "/quizzes/{quiz_id}",
    response_model=QuizSessionResponse,
)
def get_quiz(
    quiz_id: str,
    db: Session = Depends(get_db),
):

    session = get_quiz_session(db, quiz_id)

    if not session:
        raise HTTPException(
            status_code=404,
            detail="Quiz not found.",
        )

    require_active_subject(db, session.subject_id)

    db_questions = get_quiz_questions(db, quiz_id)

    response_questions = [
        QuizQuestionResponse(
            id=q.id,
            question_text=q.question_text,
            options={
                "A": q.option_a,
                "B": q.option_b,
                "C": q.option_c,
                "D": q.option_d,
            },
        )
        for q in db_questions
    ]

    return QuizSessionResponse(
        id=session.id,
        subject_id=session.subject_id,
        num_questions=session.num_questions,
        status=session.status,
        questions=response_questions,
    )


# --------------------------------------------------
# POST /quizzes/{quiz_id}/submit
# --------------------------------------------------

@router.post(
    "/quizzes/{quiz_id}/submit",
    response_model=QuizSubmitResponse,
)
def submit_quiz_endpoint(
    quiz_id: str,
    request: QuizSubmitRequest,
    db: Session = Depends(get_db),
):

    session = get_quiz_session(db, quiz_id)

    if not session:
        raise HTTPException(
            status_code=404,
            detail="Quiz not found.",
        )

    require_active_subject(db, session.subject_id)

    if session.status == "submitted":
        raise HTTPException(
            status_code=400,
            detail="Quiz already submitted.",
        )

    db_questions = get_quiz_questions(db, quiz_id)
    question_map = {q.id: q for q in db_questions}

    # Normalize and validate submitted answers.
    submissions_dict: dict[str, str] = {}

    for ans in request.answers:
        option = ans.selected_option.upper()

        if ans.question_id not in question_map:
            raise HTTPException(
                status_code=400,
                detail=f"Invalid question ID: {ans.question_id}",
            )

        if option not in {"A", "B", "C", "D"}:
            raise HTTPException(
                status_code=422,
                detail=f"Invalid option: {ans.selected_option}",
            )

        submissions_dict[ans.question_id] = option

    # Build submission records for all questions.
    # Unanswered questions count as incorrect with submitted_option = None.
    prepared_submissions = []
    results = []

    for q in db_questions:
        submitted_option = submissions_dict.get(q.id)
        is_correct = (
            submitted_option is not None
            and submitted_option == q.correct_option
        )

        prepared_submissions.append({
            "question_id": q.id,
            "submitted_option": submitted_option,
            "is_correct": is_correct,
        })

        results.append(
            QuizSubmitResult(
                question_id=q.id,
                submitted_option=submitted_option,
                correct_option=q.correct_option,
                is_correct=is_correct,
                explanation=q.explanation,
            )
        )

    try:
        updated_session = submit_quiz(
            db, quiz_id, prepared_submissions,
        )
    except ValueError as e:
        raise HTTPException(
            status_code=400,
            detail=str(e),
        )

    percentage = round(
        (updated_session.score / updated_session.num_questions) * 100,
        2,
    )

    return QuizSubmitResponse(
        quiz_id=updated_session.id,
        score=updated_session.score,
        total=updated_session.num_questions,
        percentage=percentage,
        results=results,
    )
