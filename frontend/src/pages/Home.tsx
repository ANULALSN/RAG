import { useState } from "react";
import { ArrowUpRight, Plus } from "lucide-react";
import { Link } from "react-router-dom";
import AddSubjectModal from "../components/subjects/AddSubjectModal";
import { useSubject } from "../context/useSubject";

function getPatternVariant(subjectId: string): number {
  let hash = 2166136261;
  for (let i = 0; i < subjectId.length; i += 1) {
    hash ^= subjectId.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash) % 4;
}

function SubjectPattern({ variant }: { variant: number }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 160 120"
      fill="none"
      className="sz-subject-card-pattern pointer-events-none absolute -right-2 -bottom-2 h-28 w-36 text-sz-text-primary opacity-[0.11]"
    >
      {variant === 0 && (
        <g stroke="currentColor" strokeWidth="1.2">
          <line x1="36" y1="120" x2="136" y2="20" />
          <line x1="56" y1="120" x2="156" y2="20" />
          <line x1="76" y1="120" x2="176" y2="20" />
          <line x1="96" y1="120" x2="196" y2="20" />
          <line x1="116" y1="120" x2="216" y2="20" />
        </g>
      )}
      {variant === 1 && (
        <g stroke="currentColor" strokeWidth="1.2">
          <rect x="44" y="24" width="104" height="84" rx="2" />
          <rect x="60" y="38" width="76" height="60" rx="2" />
          <rect x="76" y="52" width="48" height="36" rx="2" />
        </g>
      )}
      {variant === 2 && (
        <g stroke="currentColor" strokeWidth="1.2">
          <circle cx="122" cy="84" r="56" />
          <circle cx="122" cy="84" r="40" />
          <circle cx="122" cy="84" r="24" />
        </g>
      )}
      {variant === 3 && (
        <g stroke="currentColor" strokeWidth="1.2">
          <path d="M24 116 C60 66, 102 48, 160 40" />
          <path d="M40 120 C76 76, 114 60, 160 54" />
          <path d="M58 122 C92 88, 126 74, 160 68" />
          <path d="M78 124 C108 98, 136 88, 160 82" />
        </g>
      )}
    </svg>
  );
}

export default function Home() {
  const { subjects, isLoading, error, refreshSubjects } = useSubject();
  const [showAddModal, setShowAddModal] = useState(false);

  return (
    <div className="sz-page-enter mx-auto max-w-6xl p-6 lg:p-8">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div className="max-w-2xl">
          <p className="text-xs font-semibold uppercase tracking-[0.12em] text-sz-primary">
            Academic Workspace
          </p>

          <h1 className="font-serif mt-2 text-[42px] font-normal leading-[1.08] tracking-[-0.02em] text-sz-text-primary sm:text-[46px]">
            What are you studying?
          </h1>

          <p className="mt-3 text-[15px] leading-6 text-sz-text-secondary">
            Choose a subject to continue studying with your course materials.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowAddModal(true)}
          className="sz-btn-press inline-flex shrink-0 items-center gap-1.5 self-start rounded-lg border border-sz-border bg-sz-surface px-3.5 py-2 text-xs font-semibold text-sz-text-primary hover:border-sz-border-strong hover:bg-sz-surface-secondary sm:self-end"
        >
          <Plus size={15} strokeWidth={1.5} className="text-sz-primary" />
          Add Subject
        </button>
      </div>

      {isLoading && (
        <p className="mt-8 text-sm text-sz-text-muted">Loading subjects...</p>
      )}

      {!isLoading && error && (
        <div className="mt-8 rounded-xl border border-sz-danger/30 bg-sz-danger/10 p-5 text-sm text-sz-danger">
          <p>{error}</p>
          <button
            type="button"
            onClick={() => void refreshSubjects()}
            className="mt-2 text-xs font-semibold text-sz-primary hover:underline"
          >
            Try again
          </button>
        </div>
      )}

      {!isLoading && !error && subjects.length === 0 && (
        <div className="mt-8 rounded-[10px] border border-sz-border bg-sz-surface p-6 text-sm text-sz-text-secondary">
          No active subjects yet. Use <span className="font-semibold text-sz-text-primary">Add Subject</span> to create your first subject.
        </div>
      )}

      {!isLoading && !error && subjects.length > 0 && (
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {subjects.map((subject, idx) => {
            const indexLabel = `${String(idx + 1).padStart(2, "0")} / SUBJECT`;
            const variant = getPatternVariant(subject.id);

            return (
              <Link
                key={subject.id}
                to={`/subjects/${subject.numeric_id}`}
                className="sz-subject-card group relative flex min-h-[118px] flex-col justify-between overflow-hidden rounded-[10px] border border-sz-border bg-sz-surface p-4"
              >
                <SubjectPattern variant={variant} />

                <div className="relative z-10 flex items-start justify-between gap-2">
                  <span className="text-[10px] font-semibold uppercase tracking-[0.1em] text-sz-primary">
                    {indexLabel}
                  </span>
                  <ArrowUpRight
                    size={16}
                    strokeWidth={1.5}
                    className="sz-subject-card-arrow shrink-0 text-sz-text-muted"
                  />
                </div>

                <div className="relative z-10 mt-4">
                  <h2 className="font-display break-words text-[22px] font-extrabold leading-[1.2] tracking-[-0.02em] text-sz-text-primary">
                    {subject.name}
                  </h2>
                  <div className="mt-3 h-px w-full bg-sz-border/75" />
                </div>
              </Link>
            );
          })}
        </div>
      )}

      <AddSubjectModal open={showAddModal} onClose={() => setShowAddModal(false)} />
    </div>
  );
}
