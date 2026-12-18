from app.analysis.question_similarity import (
    cosine_similarity,
    classify_similarity,
)
from app.db.question_repository import list_questions
from app.db.question_paper_repository import list_indexed_question_papers
from app.retrieval.question_embeddings import get_valid_question_embeddings


def find_repeated_questions(
    source_questions,
    comparison_questions,
    embeddings,
):
    """Compare two papers using already-persisted question embeddings."""
    matches = []

    for source_question in source_questions:
        for comparison_question in comparison_questions:
            score = cosine_similarity(
                embeddings[source_question.id],
                embeddings[comparison_question.id],
            )

            if classify_similarity(score) != "repeated":
                continue

            matches.append(
                {
                    "source_question_id": source_question.id,
                    "source_question_number": source_question.question_number,
                    "source_question_text": source_question.text,
                    "comparison_question_id": comparison_question.id,
                    "comparison_question_number": comparison_question.question_number,
                    "comparison_question_text": comparison_question.text,
                    "similarity_score": round(score, 4),
                }
            )

    matches.sort(key=lambda match: match["similarity_score"], reverse=True)
    return matches


def find_subject_repeated_questions(db, subject_id: str):
    """Find repeated questions without regenerating Ollama embeddings."""
    papers = list_indexed_question_papers(db, subject_id)
    questions_by_paper = {
        paper.id: list_questions(db, paper.id)
        for paper in papers
    }
    all_questions = [
        question
        for questions in questions_by_paper.values()
        for question in questions
    ]
    embeddings = get_valid_question_embeddings(all_questions, subject_id)
    results = []

    for index, source_paper in enumerate(papers):
        source_questions = questions_by_paper[source_paper.id]
        for comparison_paper in papers[index + 1:]:
            comparison_questions = questions_by_paper[comparison_paper.id]
            matches = find_repeated_questions(
                source_questions,
                comparison_questions,
                embeddings,
            )

            for match in matches:
                results.append(
                    {
                        "source_paper": {
                            "id": source_paper.id,
                            "display_name": source_paper.display_name,
                            "exam_session": source_paper.exam_session,
                        },
                        "comparison_paper": {
                            "id": comparison_paper.id,
                            "display_name": comparison_paper.display_name,
                            "exam_session": comparison_paper.exam_session,
                        },
                        "similarity_score": match["similarity_score"],
                        "source_question": {
                            "id": match["source_question_id"],
                            "number": match["source_question_number"],
                            "text": match["source_question_text"],
                        },
                        "comparison_question": {
                            "id": match["comparison_question_id"],
                            "number": match["comparison_question_number"],
                            "text": match["comparison_question_text"],
                        },
                    }
                )

    results.sort(key=lambda result: result["similarity_score"], reverse=True)
    return results