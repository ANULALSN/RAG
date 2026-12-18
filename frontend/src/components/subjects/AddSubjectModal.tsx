import { useEffect, useState } from "react";
import { Loader2, X } from "lucide-react";
import { useNavigate } from "react-router-dom";

import { useSubject } from "../../context/useSubject";

function formatConflictMessage(message: string): string {
  if (message.toLowerCase().includes("already exists")) {
    return `${message} Check active or archived subjects.`;
  }
  return message;
}

interface AddSubjectModalProps {
  open: boolean;
  onClose: () => void;
}

export default function AddSubjectModal({ open, onClose }: AddSubjectModalProps) {
  if (!open) return null;
  return <AddSubjectModalDialog onClose={onClose} />;
}

function AddSubjectModalDialog({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const { addSubject } = useSubject();

  const [name, setName] = useState("");
  const [shortName, setShortName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isAdding, setIsAdding] = useState(false);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isAdding) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isAdding, onClose]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isAdding) return;

    const trimmed = name.trim();
    if (!trimmed) {
      setError("Subject name is required.");
      return;
    }

    setIsAdding(true);
    setError(null);
    try {
      const created = await addSubject({
        name: trimmed,
        short_name: shortName.trim() || undefined,
      });
      onClose();
      navigate(`/subjects/${created.numeric_id}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to create subject.";
      setError(formatConflictMessage(msg));
    } finally {
      setIsAdding(false);
    }
  };

  return (
    <div
      className="sz-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      onClick={() => {
        if (!isAdding) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="add-subject-title"
        className="sz-modal-panel w-full max-w-md rounded-xl border border-sz-border bg-sz-surface p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h2 id="add-subject-title" className="font-display text-lg font-semibold text-sz-text-primary">
            Add Subject
          </h2>
          <button
            type="button"
            aria-label="Close dialog"
            disabled={isAdding}
            onClick={onClose}
            className="sz-btn-press rounded-md p-1 text-sz-text-muted hover:bg-sz-surface-secondary hover:text-sz-text-primary"
          >
            <X size={16} strokeWidth={1.5} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div>
            <label className="block text-xs font-medium text-sz-text-secondary">
              Subject name <span className="text-sz-danger">*</span>
            </label>
            <input
              type="text"
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Artificial Intelligence"
              className="mt-1.5 w-full rounded-lg border border-sz-border bg-sz-background px-3 py-2 text-sm text-sz-text-primary outline-none transition-colors placeholder:text-sz-text-muted focus:border-sz-primary"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-sz-text-secondary">
              Short name (optional)
            </label>
            <input
              type="text"
              maxLength={16}
              value={shortName}
              onChange={(e) => setShortName(e.target.value)}
              placeholder="e.g. AI"
              className="mt-1.5 w-full rounded-lg border border-sz-border bg-sz-background px-3 py-2 text-sm text-sz-text-primary outline-none transition-colors placeholder:text-sz-text-muted focus:border-sz-primary"
            />
          </div>

          {error && (
            <p className="rounded-lg border border-sz-danger/30 bg-sz-danger/10 px-3 py-2 text-xs text-sz-danger">
              {error}
            </p>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={isAdding}
              onClick={onClose}
              className="sz-btn-press rounded-lg border border-sz-border px-4 py-2 text-xs font-medium text-sz-text-secondary hover:bg-sz-surface-secondary hover:text-sz-text-primary"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isAdding}
              className="sz-btn-press inline-flex items-center gap-1.5 rounded-lg bg-sz-primary px-4 py-2 text-xs font-semibold text-[#1E1E1C] hover:bg-sz-primary-hover disabled:opacity-60"
            >
              {isAdding && <Loader2 size={13} strokeWidth={1.5} className="animate-spin" />}
              Add Subject
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
