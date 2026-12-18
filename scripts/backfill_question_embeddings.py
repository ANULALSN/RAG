"""Deliberately backfill stored vectors for existing indexed question papers."""

from pathlib import Path
import sys

PROJECT_ROOT = Path(__file__).resolve().parents[1]
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from app.db.database import SessionLocal
from app.db.question_paper_repository import list_indexed_question_papers
from app.db.question_repository import list_questions
from app.retrieval.question_embeddings import persist_question_embeddings


SUBJECTS = (
    "big-data",
    "dbms",
    "computer-networks",
    "operating-systems",
)


def main() -> None:
    db = SessionLocal()
    embedded_count = 0

    try:
        for subject_id in SUBJECTS:
            papers = list_indexed_question_papers(db, subject_id)
            for paper in papers:
                questions = list_questions(db, paper.id)
                added = persist_question_embeddings(questions, subject_id)
                embedded_count += added
                print(f"{subject_id} | {paper.display_name}: {added} vector(s) written")
    finally:
        db.close()

    print(f"Backfill complete. {embedded_count} vector(s) written.")


if __name__ == "__main__":
    main()