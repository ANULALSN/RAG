import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";

import { getQuestionBankQuestions, type QuestionBankQuestion } from "../api/questionBank";
import { useSubject } from "../context/useSubject";

interface QuestionCardProps {
  question: QuestionBankQuestion;
}

function QuestionCard({ question }: QuestionCardProps) {
  return (
    <article className="rounded-xl border border-sz-border bg-sz-surface p-5">
      <div className="flex flex-col md:flex-row md:items-start gap-4">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap gap-2 mb-3 text-xs font-medium text-sz-text-muted">
             <span className="uppercase tracking-wide">{question.section}</span>
             {question.exam_session && (
               <>
                 <span>•</span>
                 <span>{question.exam_session}</span>
               </>
             )}
          </div>

          <p className="mb-2 text-sm font-medium text-sz-primary">
            Question {question.question_number}
          </p>
          <p className="text-sm leading-6 text-sz-text-secondary whitespace-pre-wrap">
            {question.text}
          </p>
          
          {question.weightage !== null && (
            <p className="mt-3 text-xs font-medium text-sz-text-muted">
              Weightage: {question.weightage} marks
            </p>
          )}
        </div>
      </div>
    </article>
  );
}

export default function QuestionBank() {
  const { subjectId } = useParams();
  const { findSubject, isLoading: isSubjectsLoading } = useSubject();
  const subject = findSubject(subjectId);

  const [questions, setQuestions] = useState<QuestionBankQuestion[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  
  const [selectedSection, setSelectedSection] = useState("");
  const [selectedExamSession, setSelectedExamSession] = useState("");

  const [availableSections, setAvailableSections] = useState<string[]>([]);
  const [availableExamSessions, setAvailableExamSessions] = useState<string[]>([]);
  const [isInitialLoadCompleted, setIsInitialLoadCompleted] = useState(false);

  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedSearch(search);
    }, 300);
    return () => clearTimeout(handler);
  }, [search]);

  useEffect(() => {
    if (!subject) return;

    let cancelled = false;

    const load = async () => {
      setIsLoading(true);
      setError(null);

      try {
        const results = await getQuestionBankQuestions(subject.id, {
          search: debouncedSearch || undefined,
          section: selectedSection || undefined,
          exam_session: selectedExamSession || undefined,
        });

        if (cancelled) return;

        setQuestions(results);

        if (!isInitialLoadCompleted) {
          const sections = new Set<string>();
          const sessions = new Set<string>();
          
          results.forEach(q => {
             if (q.section) sections.add(q.section);
             if (q.exam_session) sessions.add(q.exam_session);
          });
          
          setAvailableSections(Array.from(sections).sort());
          setAvailableExamSessions(Array.from(sessions).sort());
          setIsInitialLoadCompleted(true);
        }
      } catch (err) {
        if (cancelled) return;
        setQuestions([]);
        setError(err instanceof Error ? err.message : "Failed to load questions.");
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
  }, [subject, debouncedSearch, selectedSection, selectedExamSession, isInitialLoadCompleted]);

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
          <span className="text-sz-text-secondary">Question Bank</span>
        </div>

        <h1 className="font-display mt-2 text-[30px] font-bold leading-tight tracking-[-0.02em] text-sz-text-primary sm:text-[32px]">
          Question Bank
        </h1>

        <p className="mt-2 text-sm text-sz-text-secondary">
          Browse and search questions from all exam papers in {subject.name}.
        </p>
      </header>
      
      <section className="mt-8">
         <div className="flex flex-col gap-3 md:flex-row md:items-center">
            <div className="flex-1">
              <input
                type="text"
                placeholder="Search questions..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full rounded-lg border border-sz-border bg-sz-surface px-4 py-2 text-sm text-sz-text-primary outline-none transition-colors placeholder:text-sz-text-muted focus:border-sz-primary"
              />
            </div>
            <div className="flex gap-3">
              <select 
                 value={selectedSection}
                 onChange={(e) => setSelectedSection(e.target.value)}
                 className="rounded-lg border border-sz-border bg-sz-surface px-4 py-2 text-sm text-sz-text-primary outline-none transition-colors focus:border-sz-primary"
              >
                 <option value="">All Sections</option>
                 {availableSections.map(s => (
                    <option key={s} value={s}>{s}</option>
                 ))}
              </select>
              
              <select 
                 value={selectedExamSession}
                 onChange={(e) => setSelectedExamSession(e.target.value)}
                 className="rounded-lg border border-sz-border bg-sz-surface px-4 py-2 text-sm text-sz-text-primary outline-none transition-colors focus:border-sz-primary"
              >
                 <option value="">All Exams</option>
                 {availableExamSessions.map(s => (
                    <option key={s} value={s}>{s}</option>
                 ))}
              </select>
            </div>
         </div>
      </section>

      <section className="mt-6">
        <div className="mb-4 flex items-center justify-between">
           <h2 className="font-display text-sm font-semibold text-sz-text-primary">
              {!isLoading && !error ? `${questions.length} Questions` : "Questions"}
           </h2>
        </div>
        
        {isLoading ? (
          <p className="text-sm text-sz-text-muted">
            Loading questions…
          </p>
        ) : error ? (
          <div className="rounded-[10px] border border-sz-danger/30 bg-sz-danger/10 px-4 py-3 text-sm text-sz-danger">
            {error}
          </div>
        ) : questions.length === 0 ? (
          <div className="rounded-[10px] border border-dashed border-sz-border bg-sz-surface/40 p-8 text-center">
            <p className="text-sm text-sz-text-muted">
              No questions match your filters.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {questions.map((question) => (
              <QuestionCard
                key={question.id}
                question={question}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
