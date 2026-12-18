import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";

import {
  getRepeatedQuestions,
  type RepeatedQuestionPairResponse,
} from "../api/repeatedQuestions";
import { useSubject } from "../context/useSubject";

function formatSimilarityPercent(score: number): string {
  return `${(score * 100).toFixed(2)}% Similar`;
}

interface RepeatedQuestionPairCardProps {
  pair: RepeatedQuestionPairResponse;
}

function RepeatedQuestionPairCard({
  pair,
}: RepeatedQuestionPairCardProps) {
  return (
    <article className="rounded-xl border border-sz-border bg-sz-surface p-5">
      <div className="grid gap-6 md:grid-cols-2">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-sz-text-muted">
            Source paper
          </p>

          <p className="mt-2 text-sm font-medium">
            {pair.source_paper.exam_session}
          </p>

          <p className="mt-3 text-xs font-medium text-sz-primary">
            Q{pair.source_question.number}
          </p>

          <p className="mt-2 text-sm leading-6 text-sz-text-secondary">
            {pair.source_question.text}
          </p>
        </div>

        <div className="min-w-0 md:border-l md:border-sz-border md:pl-6">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-sz-text-muted">
            Comparison paper
          </p>

          <p className="mt-2 text-sm font-medium">
            {pair.comparison_paper.exam_session}
          </p>

          <p className="mt-3 text-xs font-medium text-sz-primary">
            Q{pair.comparison_question.number}
          </p>

          <p className="mt-2 text-sm leading-6 text-sz-text-secondary">
            {pair.comparison_question.text}
          </p>
        </div>
      </div>

      <p className="mt-6 text-center text-sm font-medium text-sz-text-primary">
        {formatSimilarityPercent(pair.similarity_score)}
      </p>
    </article>
  );
}

export default function RepeatedQuestions() {
  const { subjectId } = useParams();
  const { findSubject, isLoading: isSubjectsLoading } = useSubject();

  const subject = findSubject(subjectId);

  const [pairs, setPairs] = useState<
    RepeatedQuestionPairResponse[]
  >([]);

  const [isLoading, setIsLoading] = useState(true);

  const [error, setError] = useState<string | null>(
    null,
  );

  useEffect(() => {
    if (!subject) {
      return;
    }

    let cancelled = false;

    const load = async () => {
      setIsLoading(true);
      setError(null);

      try {
        const results = await getRepeatedQuestions(
          subject.id,
        );

        if (cancelled) {
          return;
        }

        setPairs(results);
      } catch (err) {
        if (cancelled) {
          return;
        }

        setPairs([]);

        setError(
          err instanceof Error
            ? err.message
            : "Failed to load repeated questions.",
        );
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    };

    load();

    return () => {
      cancelled = true;
    };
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
          <h1 className="font-display text-xl font-bold text-sz-text-primary">
            Subject not found
          </h1>

          <p className="mt-2 text-sm text-sz-text-secondary">
            The subject you're looking for doesn't exist.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="sz-page-enter mx-auto max-w-7xl p-6 lg:p-8">
      <header>
        <div className="flex items-center gap-2 text-xs font-medium text-sz-text-muted">
          <Link
            to={`/subjects/${subject.numeric_id}`}
            className="transition-colors hover:text-sz-primary"
          >
            {subject.name}
          </Link>
          <span>/</span>
          <span className="text-sz-text-secondary">Repeated Questions</span>
        </div>

        <h1 className="font-display mt-2 text-[30px] font-bold leading-tight tracking-[-0.02em] text-sz-text-primary sm:text-[32px]">
          Repeated Questions
        </h1>

        <p className="mt-2 text-sm text-sz-text-secondary">
          Semantically similar questions across exam papers
          in {subject.name}.
        </p>
      </header>

      <section className="mt-8">
        {isLoading ? (
          <p className="text-sm text-sz-text-muted">
            Loading repeated questions…
          </p>
        ) : error ? (
          <div className="rounded-[10px] border border-sz-danger/30 bg-sz-danger/10 px-4 py-3 text-sm text-sz-danger">
            {error}
          </div>
        ) : pairs.length === 0 ? (
          <div className="rounded-[10px] border border-dashed border-sz-border bg-sz-surface/40 p-8 text-center">
            <p className="text-sm text-sz-text-muted">
              No repeated questions found.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {pairs.map((pair) => (
              <RepeatedQuestionPairCard
                key={`${pair.source_question.id}-${pair.comparison_question.id}`}
                pair={pair}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
