from datetime import datetime, timezone
from sqlalchemy.orm import Session
from sqlalchemy.exc import IntegrityError
from typing import List, Dict, Optional

from app.db.models import QuizSession, QuizQuestion, QuizSubmission

def create_quiz_session(db: Session, subject_id: str, num_questions: int) -> QuizSession:
    quiz = QuizSession(
        subject_id=subject_id,
        num_questions=num_questions,
        status="in_progress"
    )
    db.add(quiz)
    db.flush()
    return quiz

def get_quiz_session(db: Session, quiz_id: str) -> Optional[QuizSession]:
    return db.query(QuizSession).filter(QuizSession.id == quiz_id).first()

def get_quiz_questions(db: Session, quiz_id: str) -> List[QuizQuestion]:
    return db.query(QuizQuestion).filter(QuizQuestion.quiz_id == quiz_id).all()

def submit_quiz(db: Session, quiz_id: str, submissions: List[dict]) -> QuizSession:
    # submissions is a list of dicts: {"question_id": str, "submitted_option": str, "is_correct": bool}
    
    quiz = get_quiz_session(db, quiz_id)
    if not quiz:
        raise ValueError("Quiz not found")
        
    if quiz.status == "submitted":
        raise ValueError("Quiz already submitted")
        
    correct_count = 0
    
    for sub in submissions:
        is_correct = sub["is_correct"]
        if is_correct:
            correct_count += 1
            
        submission_record = QuizSubmission(
            quiz_id=quiz_id,
            question_id=sub["question_id"],
            submitted_option=sub["submitted_option"],
            is_correct=is_correct
        )
        db.add(submission_record)
        
    quiz.correct_count = correct_count
    quiz.score = correct_count
    quiz.status = "submitted"
    quiz.submitted_at = datetime.now(timezone.utc)
    
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise ValueError("Duplicate submission detected or constraint failed")
        
    db.refresh(quiz)
    return quiz
