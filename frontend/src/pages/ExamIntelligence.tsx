import { useEffect, useState } from "react";
import { ArrowRight } from "lucide-react";
import { Link, useParams } from "react-router-dom";

import { getQuestionPapers, type QuestionPaper } from "../api/questionPapers";
import { getRepeatedQuestions, type RepeatedQuestionPairResponse } from "../api/repeatedQuestions";
import { getQuestionPaperOverview, type QuestionPaperOverview } from "../api/examIntelligence";
import { useSubject } from "../context/useSubject";

function ErrorMessage({ message }: { message: string }) {
  return (
    <div className="rounded-[10px] border border-sz-danger/30 bg-sz-danger/10 px-4 py-3 text-sm text-sz-danger">
      {message}
    </div>
  );
}

function RepeatedQuestionCard({ pair }: { pair: RepeatedQuestionPairResponse }) {
  return (
    <article className="rounded-xl border border-sz-border bg-sz-surface p-5">
      <div className="grid gap-6 md:grid-cols-2">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-sz-text-muted">Source paper</p>
          <p className="mt-2 text-sm font-medium">{pair.source_paper.exam_session ?? pair.source_paper.display_name}</p>
          <p className="mt-3 text-xs font-medium text-sz-primary">Q{pair.source_question.number}</p>
          <p className="mt-2 text-sm leading-6 text-sz-text-secondary">{pair.source_question.text}</p>
        </div>
        <div className="min-w-0 md:border-l md:border-sz-border md:pl-6">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-sz-text-muted">Comparison paper</p>
          <p className="mt-2 text-sm font-medium">{pair.comparison_paper.exam_session ?? pair.comparison_paper.display_name}</p>
          <p className="mt-3 text-xs font-medium text-sz-primary">Q{pair.comparison_question.number}</p>
          <p className="mt-2 text-sm leading-6 text-sz-text-secondary">{pair.comparison_question.text}</p>
        </div>
      </div>
      <p className="mt-6 text-center text-sm font-medium text-sz-text-primary">{(pair.similarity_score * 100).toFixed(2)}% Similar</p>
    </article>
  );
}

function PaperStructure({ paper, overview }: { paper: QuestionPaper; overview: QuestionPaperOverview }) {
  return (
    <article className="rounded-xl border border-sz-border bg-sz-surface p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-medium">{paper.exam_session ?? paper.display_name}</h3>
        <p className="text-xs text-sz-text-muted">Maximum marks: {overview.maximum_marks}</p>
      </div>
      <div className="mt-4 space-y-3">
        {Object.entries(overview.sections).map(([section, data]) => (
          <div key={section} className="rounded-lg bg-sz-surface-secondary px-4 py-3 text-sm text-sz-text-secondary">
            <p className="font-medium text-sz-text-primary">Section {section}</p>
            <p className="mt-1">{data.available_questions} available questions{data.answerable_questions !== null && ` · ${data.answerable_questions} answerable`}</p>
            <p className="mt-1">{data.weightage_per_question !== null && `Weightage per question: ${data.weightage_per_question} · `}Section weightage: {data.section_weightage} · Section marks: {data.section_marks}</p>
          </div>
        ))}
      </div>
    </article>
  );
}

export default function ExamIntelligence() {
  const { subjectId } = useParams();
  const { findSubject, isLoading: isSubjectsLoading } = useSubject();
  const subject = findSubject(subjectId);
  const [papers, setPapers] = useState<QuestionPaper[]>([]);
  const [repeatedQuestions, setRepeatedQuestions] = useState<RepeatedQuestionPairResponse[]>([]);
  const [paperError, setPaperError] = useState<string | null>(null);
  const [repeatedError, setRepeatedError] = useState<string | null>(null);
  const [overviews, setOverviews] = useState<Record<string, QuestionPaperOverview>>({});
  const [overviewErrors, setOverviewErrors] = useState<Record<string, string>>({});
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingOverviews, setIsLoadingOverviews] = useState(false);

  useEffect(() => {
    if (!subject) return;
    let cancelled = false;

    const loadOverviews = async (indexedPapers: QuestionPaper[]) => {
      if (indexedPapers.length === 0) return;
      setIsLoadingOverviews(true);
      const results = await Promise.allSettled(indexedPapers.map(async (paper) => ({ paperId: paper.id, overview: await getQuestionPaperOverview(paper.id) })));
      if (cancelled) return;
      const nextOverviews: Record<string, QuestionPaperOverview> = {};
      const nextErrors: Record<string, string> = {};
      results.forEach((result, index) => {
        const paper = indexedPapers[index];
        if (result.status === "fulfilled") nextOverviews[result.value.paperId] = result.value.overview;
        else nextErrors[paper.id] = result.reason instanceof Error ? result.reason.message : "Failed to load paper structure.";
      });
      setOverviews(nextOverviews);
      setOverviewErrors(nextErrors);
      setIsLoadingOverviews(false);
    };

    const load = async () => {
      setIsLoading(true);
      setPaperError(null);
      setRepeatedError(null);
      setPapers([]);
      setRepeatedQuestions([]);
      setOverviews({});
      setOverviewErrors({});
      const [paperResult, repeatedResult] = await Promise.allSettled([
        getQuestionPapers(subject.id),
        getRepeatedQuestions(subject.id),
      ]);
      if (cancelled) return;
      if (paperResult.status === "fulfilled") {
        setPapers(paperResult.value);
        void loadOverviews(paperResult.value.filter((paper) => paper.status === "indexed"));
      } else {
        setPaperError(paperResult.reason instanceof Error ? paperResult.reason.message : "Failed to load question papers.");
      }
      if (repeatedResult.status === "fulfilled") setRepeatedQuestions(repeatedResult.value);
      else setRepeatedError(repeatedResult.reason instanceof Error ? repeatedResult.reason.message : "Failed to load repeated questions.");
      setIsLoading(false);
    };
    void load();
    return () => { cancelled = true; };
  }, [subject]);

  if (isSubjectsLoading) {
    return <div className="flex min-h-full items-center justify-center p-6"><p className="text-sm text-sz-text-muted">Loading subject...</p></div>;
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
          <span className="text-sz-text-secondary">Exam Intelligence</span>
        </div>
        <h1 className="font-display mt-2 text-[30px] font-bold leading-tight tracking-[-0.02em] text-sz-text-primary sm:text-[32px]">
          Exam Intelligence
        </h1>
        <p className="mt-2 text-sm text-sz-text-secondary">
          Evidence from previous examination papers in {subject.name}.
        </p>
      </header>

      {isLoading ? (
        <p className="mt-8 text-sm text-sz-text-muted">Loading exam intelligence…</p>
      ) : (
        <div className="mt-8 space-y-10">
          <section>
            <div className="mb-4 flex items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-[18px] font-semibold tracking-[-0.01em] text-sz-text-primary">
                  Repeated Questions
                </h2>
                <p className="mt-1 text-sm text-sz-text-secondary">
                  Semantically similar questions found across previous examination papers.
                </p>
              </div>
              <Link
                to={`/subjects/${subject.numeric_id}/repeated-questions`}
                className="shrink-0 text-xs font-semibold text-sz-primary hover:text-sz-primary-hover"
              >
                View all repeated questions
              </Link>
            </div>
            {repeatedError ? (
              <ErrorMessage message={repeatedError} />
            ) : repeatedQuestions.length === 0 ? (
              <div className="rounded-[10px] border border-dashed border-sz-border bg-sz-surface/40 p-6 text-center">
                <p className="text-sm text-sz-text-muted">No repeated questions found.</p>
              </div>
            ) : (
              <div className="space-y-4">
                {repeatedQuestions.map((pair) => (
                  <RepeatedQuestionCard
                    key={`${pair.source_question.id}-${pair.comparison_question.id}`}
                    pair={pair}
                  />
                ))}
              </div>
            )}
          </section>

          <section>
            <div className="mb-4">
              <h2 className="font-display text-[18px] font-semibold tracking-[-0.01em] text-sz-text-primary">
                Previous Exam Papers
              </h2>
              <p className="mt-1 text-sm text-sz-text-secondary">
                Indexed examination papers available for this subject.
              </p>
            </div>
            {paperError ? (
              <ErrorMessage message={paperError} />
            ) : papers.length === 0 ? (
              <div className="rounded-[10px] border border-dashed border-sz-border bg-sz-surface/40 p-6 text-center">
                <p className="text-sm text-sz-text-muted">No question papers found for this subject.</p>
              </div>
            ) : (
              <div className="space-y-3">
                {papers.map((paper) => (
                  <Link
                    key={paper.id}
                    to={`/subjects/${subject.numeric_id}/question-papers/${paper.id}`}
                    className="group flex items-start justify-between gap-4 rounded-[10px] border border-sz-border bg-sz-surface p-5 transition-colors duration-150 hover:border-sz-border-strong hover:bg-sz-surface-secondary"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-[15px] font-semibold text-sz-text-primary">{paper.display_name}</p>
                      {paper.exam_session && (
                        <p className="mt-1 text-sm text-sz-text-secondary">{paper.exam_session}</p>
                      )}
                      <p className="mt-2.5 text-xs text-sz-text-muted">
                        {paper.status} · {paper.question_count} questions · {paper.page_count} pages
                      </p>
                    </div>
                    <ArrowRight
                      size={16}
                      strokeWidth={1.5}
                      className="mt-1 shrink-0 text-sz-text-muted transition-transform duration-150 group-hover:translate-x-1 group-hover:text-sz-primary"
                    />
                  </Link>
                ))}
              </div>
            )}
          </section>

          <section>
            <div className="mb-4">
              <h2 className="font-display text-[18px] font-semibold tracking-[-0.01em] text-sz-text-primary">
                Observed Paper Structure
              </h2>
              <p className="mt-1 text-sm text-sz-text-secondary">
                Based on the structure parsed from indexed previous papers.
              </p>
            </div>
            {paperError ? (
              <ErrorMessage message={paperError} />
            ) : papers.filter((paper) => paper.status === "indexed").length === 0 ? (
              <div className="rounded-[10px] border border-dashed border-sz-border bg-sz-surface/40 p-6 text-center">
                <p className="text-sm text-sz-text-muted">
                  No indexed papers are available for structure analysis.
                </p>
              </div>
            ) : isLoadingOverviews ? (
              <p className="text-sm text-sz-text-muted">Loading parsed paper structure…</p>
            ) : (
              <div className="space-y-4">
                {papers
                  .filter((paper) => paper.status === "indexed")
                  .map((paper) =>
                    overviews[paper.id] ? (
                      <PaperStructure key={paper.id} paper={paper} overview={overviews[paper.id]} />
                    ) : (
                      <ErrorMessage
                        key={paper.id}
                        message={`${paper.display_name}: ${
                          overviewErrors[paper.id] ?? "Paper structure is unavailable."
                        }`}
                      />
                    ),
                  )}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}