import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";

import {
  getQuestionPaper,
  getQuestionPaperQuestions,
  type Question,
  type QuestionPaper as QuestionPaperData,
} from "../api/questionPapers";
import { useSubject } from "../context/useSubject";

export default function QuestionPaper() {
  const { subjectId, paperId } = useParams();
  const { findSubject, isLoading: isSubjectsLoading } = useSubject();
  const subject = findSubject(subjectId);
  const [paper, setPaper] = useState<QuestionPaperData | null>(null);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!subject || !paperId) return;
    let cancelled = false;
    const load = async () => {
      setIsLoading(true);
      setError(null);
      setPaper(null);
      setQuestions([]);
      try {
        const [paperResult, questionResults] = await Promise.all([
          getQuestionPaper(paperId),
          getQuestionPaperQuestions(paperId),
        ]);
        if (cancelled) return;
        if (paperResult.subject_id !== subject.id) {
          setError("Question paper not found for this subject.");
          return;
        }
        setPaper(paperResult);
        setQuestions(questionResults);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "Failed to load question paper.");
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    };
    load();
    return () => { cancelled = true; };
  }, [paperId, subject]);

  if (isSubjectsLoading) {
    return (
      <div className="flex min-h-full items-center justify-center p-6">
        <p className="text-sm text-sz-text-muted">Loading subject...</p>
      </div>
    );
  }

  if (!subject) {
    return (
      <div className="flex min-h-full items-center justify-center p-6">
        <div className="text-center">
          <h1 className="font-display text-xl font-bold text-sz-text-primary">Subject not found</h1>
          <p className="mt-2 text-sm text-sz-text-secondary">
            The subject you&apos;re looking for doesn&apos;t exist.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="sz-page-enter mx-auto max-w-7xl p-6 lg:p-8">
      <header>
        <div className="flex items-center gap-2 text-xs font-medium text-sz-text-muted">
          <Link to={`/subjects/${subject.numeric_id}`} className="transition-colors hover:text-sz-primary">
            {subject.name}
          </Link>
          <span>/</span>
          <Link to={`/subjects/${subject.numeric_id}/question-papers`} className="transition-colors hover:text-sz-primary">
            Question Papers
          </Link>
          <span>/</span>
          <span className="truncate text-sz-text-secondary">{paper?.display_name ?? "Paper"}</span>
        </div>
        {isLoading ? (
          <p className="mt-8 text-sm text-sz-text-muted">Loading question paper…</p>
        ) : error ? (
          <div className="mt-8 rounded-[10px] border border-sz-danger/30 bg-sz-danger/10 px-4 py-3 text-sm text-sz-danger">
            {error}
          </div>
        ) : paper ? (
          <>
            <h1 className="font-display mt-2 text-[30px] font-bold leading-tight tracking-[-0.02em] text-sz-text-primary sm:text-[32px]">
              {paper.display_name}
            </h1>
            <div className="mt-3 space-y-1 text-sm text-sz-text-secondary">
              {paper.exam_session && <p>{paper.exam_session}</p>}
              {paper.exam_title && <p>{paper.exam_title}</p>}
              {paper.course_code && <p>{paper.course_code}</p>}
              <p className="text-xs text-sz-text-muted">
                {paper.status} · {paper.page_count} pages · {paper.question_count} questions
              </p>
            </div>
            <section className="mt-8">
              <h2 className="font-display text-[18px] font-semibold tracking-[-0.01em] text-sz-text-primary">
                Questions
              </h2>
              {questions.length === 0 ? (
                <p className="mt-4 text-sm text-sz-text-muted">No questions were found for this paper.</p>
              ) : (
                <div className="mt-4 space-y-3">
                  {questions.map((question) => (
                    <article
                      key={question.id}
                      className="rounded-[10px] border border-sz-border bg-sz-surface p-5"
                    >
                      <div className="flex items-start gap-4">
                        <span className="font-display w-8 shrink-0 text-sm font-bold text-sz-primary">
                          Q{question.question_number}
                        </span>
                        <div className="min-w-0 flex-1">
                          {question.section && (
                            <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-sz-primary">
                              Section {question.section}
                            </p>
                          )}
                          <p className="mt-1.5 text-sm leading-6 text-sz-text-primary">{question.text}</p>
                          <p className="mt-2.5 text-xs text-sz-text-muted">
                            Page {question.page}
                            {question.weightage !== null && ` · Weightage ${question.weightage}`}
                          </p>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>
          </>
        ) : null}
      </header>
    </div>
  );
}
