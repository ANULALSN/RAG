import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Archive,
  BookOpen,
  Brain,
  FileQuestion,
  HelpCircle,
  Loader2,
  MoreHorizontal,
  Pencil,
  Plus,
  RotateCcw,
  X,
} from "lucide-react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";

import { getArchivedSubjects, type Subject } from "../../api/subjects";
import { useSubject } from "../../context/useSubject";
import AddSubjectModal from "../subjects/AddSubjectModal";
import BrandWordmark from "../ui/BrandWordmark";

function formatConflictMessage(message: string): string {
  if (message.toLowerCase().includes("already exists")) {
    return `${message} Check active or archived subjects.`;
  }
  return message;
}

interface MenuState {
  subject: Subject;
  top: number;
  left: number;
}

export default function Sidebar() {
  const location = useLocation();
  const navigate = useNavigate();
  const {
    subjects,
    isLoading,
    error: subjectsError,
    refreshSubjects,
    editSubject,
    archiveSubjectById,
    restoreSubjectById,
    findSubject,
  } = useSubject();

  const subjectMatch = location.pathname.match(/^\/subjects\/([^/]+)(?:\/|$)/);
  const currentSubject = findSubject(subjectMatch?.[1]);

  const routeKey = currentSubject ? currentSubject.numeric_id : null;
  const questionPapersPath = routeKey ? `/subjects/${routeKey}/question-papers` : null;
  const questionBankPath = routeKey ? `/subjects/${routeKey}/question-bank` : null;
  const knowledgeBasePath = routeKey ? `/subjects/${routeKey}/knowledge` : null;
  const examIntelligencePath = routeKey ? `/subjects/${routeKey}/exam-intelligence` : null;
  const quizPath = routeKey ? `/subjects/${routeKey}/quiz` : null;

  // Portal dropdown menu state
  const [menuState, setMenuState] = useState<MenuState | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const menuTriggerRef = useRef<HTMLButtonElement | null>(null);

  // Add dialog
  const [showAddModal, setShowAddModal] = useState(false);

  // Rename dialog
  const [renameTarget, setRenameTarget] = useState<Subject | null>(null);
  const [renameName, setRenameName] = useState("");
  const [renameShortName, setRenameShortName] = useState("");
  const [renameError, setRenameError] = useState<string | null>(null);
  const [isRenaming, setIsRenaming] = useState(false);

  // Archive confirmation dialog
  const [archiveTarget, setArchiveTarget] = useState<Subject | null>(null);
  const [archiveError, setArchiveError] = useState<string | null>(null);
  const [isArchiving, setIsArchiving] = useState(false);

  // Archived subjects management dialog
  const [showArchivedModal, setShowArchivedModal] = useState(false);
  const [archivedList, setArchivedList] = useState<Subject[]>([]);
  const [archivedLoading, setArchivedLoading] = useState(false);
  const [archivedError, setArchivedError] = useState<string | null>(null);
  const [restoringId, setRestoringId] = useState<string | null>(null);

  const closeMenu = useCallback((restoreFocus = false) => {
    setMenuState(null);
    if (restoreFocus) {
      menuTriggerRef.current?.focus();
    }
  }, []);

  useEffect(() => {
    if (!menuState) return;

    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        menuRef.current?.contains(target) ||
        menuTriggerRef.current?.contains(target)
      ) {
        return;
      }
      closeMenu(false);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        closeMenu(true);
      }
    };

    const handleScrollOrResize = () => {
      closeMenu(false);
    };

    window.addEventListener("mousedown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("resize", handleScrollOrResize);
    window.addEventListener("scroll", handleScrollOrResize, true);

    return () => {
      window.removeEventListener("mousedown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("resize", handleScrollOrResize);
      window.removeEventListener("scroll", handleScrollOrResize, true);
    };
  }, [menuState, closeMenu]);

  useEffect(() => {
    if (!menuState) return;
    const firstItem = menuRef.current?.querySelector<HTMLButtonElement>('[role="menuitem"]');
    firstItem?.focus();
  }, [menuState]);

  const handleToggleMenu = (
    subject: Subject,
    trigger: HTMLButtonElement,
  ) => {
    if (menuState?.subject.id === subject.id) {
      closeMenu(false);
      return;
    }

    menuTriggerRef.current = trigger;
    const rect = trigger.getBoundingClientRect();
    const menuWidth = 172;
    const menuHeight = 84;
    const margin = 8;

    const left = Math.min(
      Math.max(margin, rect.right - menuWidth),
      window.innerWidth - menuWidth - margin,
    );
    const fitsBelow = rect.bottom + 4 + menuHeight <= window.innerHeight - margin;
    const top = fitsBelow
      ? rect.bottom + 4
      : Math.max(margin, rect.top - menuHeight - 4);

    setMenuState({ subject, top, left });
  };

  const handleOpenRename = (subject: Subject) => {
    closeMenu(false);
    setRenameTarget(subject);
    setRenameName(subject.name);
    setRenameShortName(subject.short_name);
    setRenameError(null);
  };

  const handleRenameSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renameTarget || isRenaming) return;

    const trimmed = renameName.trim();
    if (!trimmed) {
      setRenameError("Subject name is required.");
      return;
    }

    setIsRenaming(true);
    setRenameError(null);
    try {
      await editSubject(renameTarget.id, {
        name: trimmed,
        short_name: renameShortName.trim() || undefined,
      });
      setRenameTarget(null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to rename subject.";
      setRenameError(formatConflictMessage(msg));
    } finally {
      setIsRenaming(false);
    }
  };

  const handleOpenArchive = (subject: Subject) => {
    closeMenu(false);
    setArchiveTarget(subject);
    setArchiveError(null);
  };

  const handleConfirmArchive = async () => {
    if (!archiveTarget || isArchiving) return;

    setIsArchiving(true);
    setArchiveError(null);
    const wasSelected = currentSubject?.id === archiveTarget.id;
    try {
      await archiveSubjectById(archiveTarget.id);
      setArchiveTarget(null);
      if (wasSelected) {
        navigate("/");
      }
    } catch (err) {
      setArchiveError(err instanceof Error ? err.message : "Failed to archive subject.");
    } finally {
      setIsArchiving(false);
    }
  };

  const handleOpenArchivedManager = async () => {
    setShowArchivedModal(true);
    setArchivedLoading(true);
    setArchivedError(null);
    try {
      const items = await getArchivedSubjects();
      setArchivedList(items);
    } catch (err) {
      setArchivedError(err instanceof Error ? err.message : "Failed to load archived subjects.");
    } finally {
      setArchivedLoading(false);
    }
  };

  const handleRestore = async (subject: Subject) => {
    if (restoringId) return;
    setRestoringId(subject.id);
    setArchivedError(null);
    try {
      await restoreSubjectById(subject.id);
      setArchivedList((prev) => prev.filter((item) => item.id !== subject.id));
    } catch (err) {
      setArchivedError(err instanceof Error ? err.message : "Failed to restore subject.");
    } finally {
      setRestoringId(null);
    }
  };

  const studyLinkClass = ({ isActive }: { isActive: boolean }) =>
    `flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-[14px] font-medium transition-colors duration-150 ${
      isActive
        ? "bg-sz-surface-secondary text-sz-text-primary"
        : "text-sz-text-secondary hover:bg-sz-surface hover:text-sz-text-primary"
    }`;

  const disabledClass =
    "flex w-full cursor-not-allowed items-center gap-2.5 rounded-lg px-2.5 py-2 text-[14px] font-medium text-sz-text-muted opacity-45";

  return (
    <>
      <aside className="hidden h-full w-64 shrink-0 flex-col border-r border-sz-border bg-sz-sidebar lg:flex">
        {/* Brand Wordmark */}
        <div className="flex h-16 shrink-0 items-center px-5">
          <NavLink to="/" aria-label="subZero Home" className="inline-flex items-center">
            <BrandWordmark size="lg" />
          </NavLink>
        </div>

        {/* New Chat */}
        <div className="shrink-0 px-4 pt-1">
          <button
            type="button"
            disabled={!currentSubject}
            onClick={() => {
              if (currentSubject) {
                navigate(`/subjects/${currentSubject.numeric_id}/chat`);
              }
            }}
            className="sz-btn-press flex w-full items-center justify-center gap-2 rounded-lg bg-sz-primary px-4 py-2 text-sm font-semibold text-[#1E1E1C] hover:bg-sz-primary-hover disabled:cursor-not-allowed disabled:opacity-45"
          >
            <Plus size={16} strokeWidth={1.75} />
            New Chat
          </button>
        </div>

        {/* Single Primary Scroll Region */}
        <nav className="min-h-0 flex-1 overflow-y-auto px-3 py-5">
          {/* Subjects */}
          <div>
            <div className="flex items-center justify-between px-2">
              <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-sz-text-muted">
                Subjects
              </p>
              <button
                type="button"
                onClick={() => setShowAddModal(true)}
                title="Add Subject"
                aria-label="Add Subject"
                className="sz-btn-press rounded-md p-1 text-sz-text-muted hover:bg-sz-surface-secondary hover:text-sz-primary"
              >
                <Plus size={15} strokeWidth={1.5} />
              </button>
            </div>

            <div className="mt-2 space-y-0.5">
              {isLoading && (
                <p className="px-2.5 py-2 text-xs text-sz-text-muted">Loading subjects...</p>
              )}

              {!isLoading && subjectsError && (
                <div className="px-2.5 py-2 text-xs text-sz-danger">
                  <p>{subjectsError}</p>
                  <button
                    type="button"
                    onClick={() => void refreshSubjects()}
                    className="mt-1 text-sz-primary hover:underline"
                  >
                    Retry
                  </button>
                </div>
              )}

              {!isLoading && !subjectsError && subjects.length === 0 && (
                <p className="px-2.5 py-2 text-xs text-sz-text-muted">
                  No active subjects. Add one to begin.
                </p>
              )}

              {subjects.map((subject) => {
                const isMenuOpen = menuState?.subject.id === subject.id;
                return (
                  <div key={subject.id} className="group relative flex items-center">
                    <NavLink
                      to={`/subjects/${subject.numeric_id}`}
                      title={subject.name}
                      className={({ isActive }) =>
                        `flex min-w-0 flex-1 items-center rounded-lg py-2 pl-2.5 pr-8 text-[14px] font-medium transition-colors duration-150 ${
                          isActive
                            ? "bg-sz-surface-secondary text-sz-text-primary"
                            : "text-sz-text-secondary hover:bg-sz-surface hover:text-sz-text-primary"
                        }`
                      }
                    >
                      <span className="min-w-0 flex-1 truncate">{subject.name}</span>
                    </NavLink>

                    <button
                      type="button"
                      aria-label={`Manage ${subject.name}`}
                      aria-haspopup="menu"
                      aria-expanded={isMenuOpen}
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        handleToggleMenu(subject, e.currentTarget);
                      }}
                      className={`sz-btn-press absolute right-1.5 rounded-md p-1 transition-opacity duration-150 ${
                        isMenuOpen
                          ? "bg-sz-surface-secondary text-sz-text-primary opacity-100"
                          : "text-sz-text-muted opacity-0 group-hover:opacity-100 focus-visible:opacity-100 hover:bg-sz-surface-secondary hover:text-sz-text-primary"
                      }`}
                    >
                      <MoreHorizontal size={15} strokeWidth={1.5} />
                    </button>
                  </div>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => void handleOpenArchivedManager()}
              className="sz-btn-press mt-2.5 flex w-full items-center gap-2 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-medium text-sz-text-muted hover:bg-sz-surface hover:text-sz-text-secondary"
            >
              <Archive size={14} strokeWidth={1.5} className="shrink-0" />
              <span className="truncate">Archived subjects</span>
            </button>
          </div>

          {/* Study Modules */}
          <div className="mt-5 border-t border-sz-border pt-5">
            <div className="space-y-0.5">
              {knowledgeBasePath ? (
                <NavLink to={knowledgeBasePath} className={studyLinkClass}>
                  <BookOpen size={16} strokeWidth={1.5} className="shrink-0" />
                  Knowledge Base
                </NavLink>
              ) : (
                <button type="button" disabled className={disabledClass}>
                  <BookOpen size={16} strokeWidth={1.5} className="shrink-0" />
                  Knowledge Base
                </button>
              )}

              {questionBankPath ? (
                <NavLink to={questionBankPath} className={studyLinkClass}>
                  <FileQuestion size={16} strokeWidth={1.5} className="shrink-0" />
                  Question Bank
                </NavLink>
              ) : (
                <button type="button" disabled className={disabledClass}>
                  <FileQuestion size={16} strokeWidth={1.5} className="shrink-0" />
                  Question Bank
                </button>
              )}

              {questionPapersPath ? (
                <NavLink to={questionPapersPath} className={studyLinkClass}>
                  <FileQuestion size={16} strokeWidth={1.5} className="shrink-0" />
                  Question Papers
                </NavLink>
              ) : (
                <button type="button" disabled className={disabledClass}>
                  <FileQuestion size={16} strokeWidth={1.5} className="shrink-0" />
                  Question Papers
                </button>
              )}

              {examIntelligencePath ? (
                <NavLink to={examIntelligencePath} className={studyLinkClass}>
                  <Brain size={16} strokeWidth={1.5} className="shrink-0" />
                  Exam Intelligence
                </NavLink>
              ) : (
                <button type="button" disabled className={disabledClass}>
                  <Brain size={16} strokeWidth={1.5} className="shrink-0" />
                  Exam Intelligence
                </button>
              )}

              {quizPath ? (
                <NavLink to={quizPath} className={studyLinkClass}>
                  <HelpCircle size={16} strokeWidth={1.5} className="shrink-0" />
                  Quiz Mode
                </NavLink>
              ) : (
                <button type="button" disabled className={disabledClass}>
                  <HelpCircle size={16} strokeWidth={1.5} className="shrink-0" />
                  Quiz Mode
                </button>
              )}
            </div>
          </div>
        </nav>
      </aside>

      {/* Portal Dropdown Menu (renders outside scroll clipping) */}
      {menuState &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            aria-label={`Actions for ${menuState.subject.name}`}
            style={{ top: menuState.top, left: menuState.left }}
            className="sz-dropdown-panel fixed z-50 w-[172px] rounded-lg border border-sz-border bg-sz-surface py-1 shadow-md"
          >
            <button
              type="button"
              role="menuitem"
              onClick={() => handleOpenRename(menuState.subject)}
              className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-medium text-sz-text-secondary transition-colors duration-150 hover:bg-sz-surface-secondary hover:text-sz-text-primary focus-visible:bg-sz-surface-secondary focus-visible:text-sz-text-primary focus-visible:outline-none"
            >
              <Pencil size={14} strokeWidth={1.5} />
              Rename Subject
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => handleOpenArchive(menuState.subject)}
              className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-medium text-sz-text-secondary transition-colors duration-150 hover:bg-sz-surface-secondary hover:text-sz-danger focus-visible:bg-sz-surface-secondary focus-visible:text-sz-danger focus-visible:outline-none"
            >
              <Archive size={14} strokeWidth={1.5} />
              Archive Subject
            </button>
          </div>,
          document.body,
        )}

      {/* Add Subject Dialog */}
      <AddSubjectModal open={showAddModal} onClose={() => setShowAddModal(false)} />

      {/* Rename Subject Dialog */}
      {renameTarget && (
        <div
          className="sz-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          onClick={() => {
            if (!isRenaming) setRenameTarget(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="rename-subject-title"
            className="sz-modal-panel w-full max-w-md rounded-xl border border-sz-border bg-sz-surface p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 id="rename-subject-title" className="font-display text-lg font-semibold text-sz-text-primary">
                Rename Subject
              </h2>
              <button
                type="button"
                aria-label="Close dialog"
                onClick={() => setRenameTarget(null)}
                className="sz-btn-press rounded-md p-1 text-sz-text-muted hover:bg-sz-surface-secondary hover:text-sz-text-primary"
              >
                <X size={16} strokeWidth={1.5} />
              </button>
            </div>

            <form onSubmit={handleRenameSubmit} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-medium text-sz-text-secondary">
                  Subject name <span className="text-sz-danger">*</span>
                </label>
                <input
                  type="text"
                  autoFocus
                  value={renameName}
                  onChange={(e) => setRenameName(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-sz-border bg-sz-background px-3 py-2 text-sm text-sz-text-primary outline-none transition-colors focus:border-sz-primary"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-sz-text-secondary">
                  Short name (optional)
                </label>
                <input
                  type="text"
                  maxLength={16}
                  value={renameShortName}
                  onChange={(e) => setRenameShortName(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-sz-border bg-sz-background px-3 py-2 text-sm text-sz-text-primary outline-none transition-colors focus:border-sz-primary"
                />
              </div>

              {renameError && (
                <p className="rounded-lg border border-sz-danger/30 bg-sz-danger/10 px-3 py-2 text-xs text-sz-danger">
                  {renameError}
                </p>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={isRenaming}
                  onClick={() => setRenameTarget(null)}
                  className="sz-btn-press rounded-lg border border-sz-border px-4 py-2 text-xs font-medium text-sz-text-secondary hover:bg-sz-surface-secondary hover:text-sz-text-primary"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isRenaming}
                  className="sz-btn-press inline-flex items-center gap-1.5 rounded-lg bg-sz-primary px-4 py-2 text-xs font-semibold text-[#1E1E1C] hover:bg-sz-primary-hover disabled:opacity-60"
                >
                  {isRenaming && <Loader2 size={13} strokeWidth={1.5} className="animate-spin" />}
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Archive Confirmation Dialog */}
      {archiveTarget && (
        <div
          className="sz-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          onClick={() => {
            if (!isArchiving) setArchiveTarget(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="archive-subject-title"
            className="sz-modal-panel w-full max-w-md rounded-xl border border-sz-border bg-sz-surface p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 id="archive-subject-title" className="font-display text-lg font-semibold text-sz-text-primary">
              Archive {archiveTarget.name}
            </h2>
            <p className="mt-2 text-sm leading-6 text-sz-text-secondary">
              Archive this subject? Its materials, chats, question papers and quizzes will be
              preserved. You can restore it later.
            </p>

            {archiveError && (
              <p className="mt-3 rounded-lg border border-sz-danger/30 bg-sz-danger/10 px-3 py-2 text-xs text-sz-danger">
                {archiveError}
              </p>
            )}

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                disabled={isArchiving}
                onClick={() => setArchiveTarget(null)}
                className="sz-btn-press rounded-lg border border-sz-border px-4 py-2 text-xs font-medium text-sz-text-secondary hover:bg-sz-surface-secondary hover:text-sz-text-primary"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isArchiving}
                onClick={() => void handleConfirmArchive()}
                className="sz-btn-press inline-flex items-center gap-1.5 rounded-lg bg-sz-primary px-4 py-2 text-xs font-semibold text-[#1E1E1C] hover:bg-sz-primary-hover disabled:opacity-60"
              >
                {isArchiving && <Loader2 size={13} strokeWidth={1.5} className="animate-spin" />}
                Archive Subject
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Manage Archived Subjects Dialog */}
      {showArchivedModal && (
        <div
          className="sz-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          onClick={() => setShowArchivedModal(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="archived-subjects-title"
            className="sz-modal-panel w-full max-w-md rounded-xl border border-sz-border bg-sz-surface p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 id="archived-subjects-title" className="font-display text-lg font-semibold text-sz-text-primary">
                Archived Subjects
              </h2>
              <button
                type="button"
                aria-label="Close dialog"
                onClick={() => setShowArchivedModal(false)}
                className="sz-btn-press rounded-md p-1 text-sz-text-muted hover:bg-sz-surface-secondary hover:text-sz-text-primary"
              >
                <X size={16} strokeWidth={1.5} />
              </button>
            </div>

            <div className="mt-4 max-h-72 space-y-2 overflow-y-auto">
              {archivedLoading && (
                <p className="py-4 text-center text-xs text-sz-text-muted">
                  Loading archived subjects...
                </p>
              )}

              {archivedError && (
                <p className="rounded-lg border border-sz-danger/30 bg-sz-danger/10 px-3 py-2 text-xs text-sz-danger">
                  {archivedError}
                </p>
              )}

              {!archivedLoading && !archivedError && archivedList.length === 0 && (
                <p className="py-4 text-center text-xs text-sz-text-muted">
                  No archived subjects.
                </p>
              )}

              {archivedList.map((subject) => (
                <div
                  key={subject.id}
                  className="flex items-center justify-between gap-3 rounded-lg border border-sz-border bg-sz-background px-3 py-2.5"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-sz-text-primary">{subject.name}</p>
                    <p className="text-xs text-sz-text-muted">{subject.short_name}</p>
                  </div>
                  <button
                    type="button"
                    disabled={restoringId === subject.id}
                    onClick={() => void handleRestore(subject)}
                    className="sz-btn-press inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-sz-border px-2.5 py-1.5 text-xs font-medium text-sz-primary hover:border-sz-primary/50 hover:bg-sz-primary-soft disabled:opacity-60"
                  >
                    {restoringId === subject.id ? (
                      <Loader2 size={13} strokeWidth={1.5} className="animate-spin" />
                    ) : (
                      <RotateCcw size={13} strokeWidth={1.5} />
                    )}
                    Restore
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
