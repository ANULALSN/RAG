import { useEffect, useState } from "react";
import { ArrowRight } from "lucide-react";
import { Link, useParams } from "react-router-dom";

import { getQuestionPapers, type QuestionPaper } from "../api/questionPapers";
import { useSubject } from "../context/useSubject";

function QuestionPaperCard({ paper, subjectId }: { paper: QuestionPaper; subjectId: number }) {
  return (
    <Link
      to={`/subjects/${subjectId}/question-papers/${paper.id}`}
      className="group flex items-start justify-between gap-4 rounded-[10px] border border-sz-border bg-sz-surface p-5 transition-colors duration-150 hover:border-sz-border-strong hover:bg-sz-surface-secondary"
    >
      <div className="min-w-0 flex-1">
        <p className="text-[15px] font-semibold text-sz-text-primary">{paper.display_name}</p>
        {(paper.exam_session || paper.course_code) && (
          <p className="mt-1 text-sm text-sz-text-secondary">
            {[paper.exam_session, paper.course_code].filter(Boolean).join(" · ")}
          </p>
        )}
        {paper.exam_title && <p className="mt-1 text-sm text-sz-text-secondary">{paper.exam_title}</p>}
        <p className="mt-2.5 text-xs text-sz-text-muted">
          {paper.question_count} questions · {paper.page_count} pages · {paper.status}
        </p>
      </div>
      <ArrowRight
        size={16}
        strokeWidth={1.5}
        className="mt-1 shrink-0 text-sz-text-muted transition-transform duration-150 group-hover:translate-x-1 group-hover:text-sz-primary"
      />
    </Link>
  );
}

export default function QuestionPapers() {
  const { subjectId } = useParams();
  const { findSubject, isLoading: isSubjectsLoading } = useSubject();
  const subject = findSubject(subjectId);
  const [papers, setPapers] = useState<QuestionPaper[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!subject) return;
    let cancelled = false;
    const load = async () => {
      setIsLoading(true);
      setError(null);
      try {
        const results = await getQuestionPapers(subject.id);
        if (!cancelled) setPapers(results);
      } catch (err) {
        if (!cancelled) {
          setPapers([]);
          setError(err instanceof Error ? err.message : "Failed to load question papers.");
        }
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    };
    load();
    return () => { cancelled = true; };
  }, [subject]);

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
          <span className="text-sz-text-secondary">Question Papers</span>
        </div>
        <h1 className="font-display mt-2 text-[30px] font-bold leading-tight tracking-[-0.02em] text-sz-text-primary sm:text-[32px]">
          Question Papers
        </h1>
        <p className="mt-2 text-sm text-sz-text-secondary">
          Previous examination papers for {subject.name}.
        </p>
      </header>
      <section className="mt-8">
        {isLoading ? (
          <p className="text-sm text-sz-text-muted">Loading question papers…</p>
        ) : error ? (
          <div className="rounded-[10px] border border-sz-danger/30 bg-sz-danger/10 px-4 py-3 text-sm text-sz-danger">
            {error}
          </div>
        ) : papers.length === 0 ? (
          <div className="rounded-[10px] border border-dashed border-sz-border bg-sz-surface/40 p-8 text-center">
            <p className="text-sm text-sz-text-muted">No question papers found for this subject.</p>
          </div>
        ) : (
          <div className="space-y-3">
            {papers.map((paper) => (
              <QuestionPaperCard key={paper.id} paper={paper} subjectId={subject.numeric_id} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
