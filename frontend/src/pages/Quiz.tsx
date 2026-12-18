import { useState } from "react";
import { ArrowLeft, CheckCircle2, Loader2, RotateCcw, XCircle } from "lucide-react";
import { Link, useParams } from "react-router-dom";

import {
  createQuiz,
  submitQuiz,
  type QuizSession,
  type QuizSubmitResponse,
} from "../api/quizzes";
import { useSubject } from "../context/useSubject";

const QUESTION_COUNTS = [3, 5, 10];

export default function Quiz() {
  const { subjectId } = useParams();
  const { findSubject, isLoading: isSubjectsLoading } = useSubject();
  const subject = findSubject(subjectId);

  const [numQuestions, setNumQuestions] = useState<number>(5);
  const [quiz, setQuiz] = useState<QuizSession | null>(null);
  const [selectedAnswers, setSelectedAnswers] = useState<Record<string, string>>({});
  const [results, setResults] = useState<QuizSubmitResponse | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
          <h1 className="text-xl font-semibold">Subject not found</h1>
          <p className="mt-2 text-sm text-sz-text-secondary">
            The subject you&apos;re looking for doesn&apos;t exist.
          </p>
        </div>
      </div>
    );
  }

  const handleGenerate = async () => {
    setIsGenerating(true);
    setError(null);
    setResults(null);
    setSelectedAnswers({});

    try {
      const session = await createQuiz(subject.id, numQuestions);
      setQuiz(session);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to generate quiz.");
    } finally {
      setIsGenerating(false);
    }
  };

  const handleSelectOption = (questionId: string, optionKey: string) => {
    if (results) return;
    setSelectedAnswers((prev) => ({ ...prev, [questionId]: optionKey }));
  };

  const handleSubmit = async () => {
    if (!quiz) return;
    setIsSubmitting(true);
    setError(null);

    const answers = Object.entries(selectedAnswers).map(([question_id, selected_option]) => ({
      question_id,
      selected_option,
    }));

    try {
      const response = await submitQuiz(quiz.id, answers);
      setResults(response);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to submit quiz.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleReset = () => {
    setQuiz(null);
    setSelectedAnswers({});
    setResults(null);
    setError(null);
  };

  const answeredCount = Object.keys(selectedAnswers).length;
  const resultByQuestionId = new Map(
    results?.results.map((item) => [item.question_id, item]) ?? [],
  );

  return (
    <div className="sz-page-enter mx-auto max-w-4xl p-6 lg:p-8">
      <Link
        to={`/subjects/${subject.numeric_id}`}
        className="inline-flex items-center gap-1.5 text-xs font-medium text-sz-text-muted transition-colors hover:text-sz-primary"
      >
        <ArrowLeft size={14} strokeWidth={1.5} />
        Back to {subject.name}
      </Link>

      <header className="mt-4">
        <div className="flex items-center gap-2 text-xs font-medium text-sz-text-muted">
          <span>{subject.name}</span>
          <span>/</span>
          <span className="text-sz-text-secondary">Quiz Mode</span>
        </div>
        <h1 className="font-display mt-2 text-[30px] font-bold leading-tight tracking-[-0.02em] text-sz-text-primary sm:text-[32px]">
          Quiz Mode
        </h1>
        <p className="mt-2 text-sm text-sz-text-secondary">
          Generate multiple-choice questions grounded in your {subject.name} course materials.
        </p>
      </header>

      {error && (
        <div className="mt-6 rounded-[10px] border border-sz-danger/30 bg-sz-danger/10 px-4 py-3 text-sm text-sz-danger">
          {error}
        </div>
      )}

      {!quiz && (
        <section className="mt-8 rounded-[10px] border border-sz-border bg-sz-surface p-6">
          <h2 className="font-display text-[18px] font-semibold tracking-[-0.01em] text-sz-text-primary">
            Start a new quiz
          </h2>
          <p className="mt-1 text-sm text-sz-text-secondary">
            Choose how many questions to generate from indexed course slides.
          </p>

          <div className="mt-5 flex flex-wrap gap-3">
            {QUESTION_COUNTS.map((count) => (
              <button
                key={count}
                type="button"
                disabled={isGenerating}
                onClick={() => setNumQuestions(count)}
                className={`sz-btn-press rounded-lg border px-4 py-2 text-sm font-medium ${
                  numQuestions === count
                    ? "border-sz-primary bg-sz-primary-soft text-sz-primary"
                    : "border-sz-border bg-sz-background text-sz-text-secondary hover:border-sz-border-strong hover:text-sz-text-primary"
                }`}
              >
                {count} Questions
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleGenerate}
            disabled={isGenerating}
            className="sz-btn-press mt-6 inline-flex items-center gap-2 rounded-lg bg-sz-primary px-5 py-2.5 text-sm font-semibold text-[#1E1E1C] hover:bg-sz-primary-hover disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isGenerating ? (
              <>
                <Loader2 size={16} strokeWidth={1.5} className="animate-spin" />
                Generating Quiz...
              </>
            ) : (
              "Generate Quiz"
            )}
          </button>

          {isGenerating && (
            <p className="mt-3 text-xs text-sz-text-muted">
              Generating your quiz. This may take a few minutes on local hardware.
            </p>
          )}
        </section>
      )}

      {quiz && results && (
        <section className="mt-8 rounded-[10px] border border-sz-border bg-sz-surface p-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-sz-text-muted">
                Quiz Results
              </p>
              <p className="font-display mt-1 text-3xl font-bold tracking-tight text-sz-text-primary">
                {results.score} / {results.total}{" "}
                <span className="text-lg font-semibold text-sz-primary">
                  ({results.percentage}%)
                </span>
              </p>
            </div>

            <button
              type="button"
              onClick={handleReset}
              className="sz-btn-press inline-flex items-center gap-2 rounded-lg border border-sz-border px-4 py-2 text-sm font-medium text-sz-text-primary hover:border-sz-border-strong hover:bg-sz-surface-secondary"
            >
              <RotateCcw size={15} strokeWidth={1.5} />
              Take Another Quiz
            </button>
          </div>
        </section>
      )}

      {quiz && (
        <section className="mt-6 space-y-5 pb-10">
          {quiz.questions.map((question, index) => {
            const result = resultByQuestionId.get(question.id);
            const selected = selectedAnswers[question.id];

            return (
              <article
                key={question.id}
                className="rounded-[10px] border border-sz-border bg-sz-surface p-5"
              >
                <div className="flex items-start justify-between gap-4">
                  <p className="text-sm font-semibold leading-6 text-sz-text-primary">
                    <span className="mr-2 text-sz-primary">Q{index + 1}.</span>
                    {question.question_text}
                  </p>

                  {result && (
                    <span
                      className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ${
                        result.is_correct
                          ? "bg-sz-success/10 text-sz-success"
                          : "bg-sz-danger/10 text-sz-danger"
                      }`}
                    >
                      {result.is_correct ? (
                        <>
                          <CheckCircle2 size={13} strokeWidth={1.5} />
                          Correct
                        </>
                      ) : (
                        <>
                          <XCircle size={13} strokeWidth={1.5} />
                          Incorrect
                        </>
                      )}
                    </span>
                  )}
                </div>

                <div className="mt-4 space-y-2">
                  {Object.entries(question.options).map(([key, text]) => {
                    const isSelected = selected === key;
                    const isCorrectOption = result?.correct_option === key;
                    const isWrongSelected =
                      result && isSelected && !result.is_correct;

                    let optionStyle =
                      "border-sz-border bg-sz-background text-sz-text-secondary hover:border-sz-border-strong hover:text-sz-text-primary";

                    if (result) {
                      if (isCorrectOption) {
                        optionStyle =
                          "border-sz-success/50 bg-sz-success/10 text-sz-text-primary";
                      } else if (isWrongSelected) {
                        optionStyle =
                          "border-sz-danger/50 bg-sz-danger/10 text-sz-text-primary";
                      } else {
                        optionStyle =
                          "border-sz-border bg-sz-background text-sz-text-muted opacity-75";
                      }
                    } else if (isSelected) {
                      optionStyle =
                        "border-sz-primary bg-sz-primary-soft text-sz-text-primary";
                    }

                    return (
                      <button
                        key={key}
                        type="button"
                        disabled={Boolean(result)}
                        onClick={() => handleSelectOption(question.id, key)}
                        className={`flex w-full items-start gap-3 rounded-lg border px-4 py-3 text-left text-sm transition-colors duration-150 ${optionStyle}`}
                      >
                        <span className="font-semibold text-sz-primary">{key}.</span>
                        <span className="flex-1">{text}</span>
                      </button>
                    );
                  })}
                </div>

                {result && (
                  <div className="mt-4 rounded-lg border border-sz-border bg-sz-background px-4 py-3 text-xs leading-5 text-sz-text-secondary">
                    <span className="font-semibold text-sz-text-primary">Explanation: </span>
                    {result.explanation}
                  </div>
                )}
              </article>
            );
          })}

          {!results && (
            <div className="flex items-center justify-between pt-2">
              <p className="text-xs text-sz-text-muted">
                {answeredCount} of {quiz.questions.length} answered
              </p>

              <button
                type="button"
                onClick={handleSubmit}
                disabled={isSubmitting}
                className="sz-btn-press inline-flex items-center gap-2 rounded-lg bg-sz-primary px-5 py-2.5 text-sm font-semibold text-[#1E1E1C] hover:bg-sz-primary-hover disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 size={16} strokeWidth={1.5} className="animate-spin" />
                    Submitting...
                  </>
                ) : (
                  "Submit Quiz"
                )}
              </button>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
