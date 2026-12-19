import { useEffect, useRef, useState } from "react";
import { AlertCircle, ArrowRight, CheckCircle2, File, Trash2, UploadCloud } from "lucide-react";
import { Link, useParams } from "react-router-dom";

import {
  deleteQuestionPaper,
  getQuestionPapers,
  uploadQuestionPaper,
  type QuestionPaper,
} from "../api/questionPapers";
import { useSubject } from "../context/useSubject";

function QuestionPaperCard({
  paper,
  subjectId,
  onDelete,
  isDeleting,
}: {
  paper: QuestionPaper;
  subjectId: number;
  onDelete: (paperId: string) => void;
  isDeleting: boolean;
}) {
  return (
    <div className="group flex items-center justify-between gap-2 rounded-[10px] border border-sz-border bg-sz-surface transition-colors duration-150 hover:border-sz-border-strong hover:bg-sz-surface-secondary">
      <Link
        to={`/subjects/${subjectId}/question-papers/${paper.id}`}
        className="flex min-w-0 flex-1 items-start justify-between gap-4 p-5"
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
      <button
        type="button"
        onClick={() => onDelete(paper.id)}
        disabled={isDeleting}
        className="sz-btn-press mr-4 shrink-0 rounded-lg p-2 text-sz-text-muted hover:bg-sz-danger/10 hover:text-sz-danger disabled:cursor-not-allowed disabled:opacity-50"
        aria-label={`Delete ${paper.display_name}`}
      >
        <Trash2 size={17} strokeWidth={1.5} />
      </button>
    </div>
  );
}

export default function QuestionPapers() {
  const { subjectId } = useParams();
  const { findSubject, isLoading: isSubjectsLoading } = useSubject();
  const subject = findSubject(subjectId);

  const [papers, setPapers] = useState<QuestionPaper[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadStatus, setUploadStatus] = useState<"idle" | "success" | "error">("idle");
  const [uploadMessage, setUploadMessage] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const fetchPapers = async (slug: string) => {
    setIsLoading(true);
    setError(null);
    try {
      const results = await getQuestionPapers(slug);
      setPapers(results);
    } catch (err) {
      setPapers([]);
      setError(err instanceof Error ? err.message : "Failed to load question papers.");
    } finally {
      setIsLoading(false);
    }
  };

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

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      setSelectedFile(e.target.files[0]);
      setUploadStatus("idle");
      setUploadMessage(null);
    }
  };

  const handleUpload = async () => {
    if (!subject || !selectedFile || isUploading) return;

    setIsUploading(true);
    setUploadStatus("idle");
    setUploadMessage(null);
    setDeleteError(null);

    try {
      const uploaded = await uploadQuestionPaper(subject.id, selectedFile);
      setUploadStatus("success");
      setUploadMessage(
        `${uploaded.display_name} processed with ${uploaded.question_count} extracted question${uploaded.question_count === 1 ? "" : "s"}.`,
      );
      setSelectedFile(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
      await fetchPapers(subject.id);
    } catch (err) {
      setUploadStatus("error");
      setUploadMessage(err instanceof Error ? err.message : "Failed to upload question paper.");
    } finally {
      setIsUploading(false);
    }
  };

  const handleDelete = async (paperId: string) => {
    if (!subject || deletingId) return;
    if (
      !confirm(
        "Are you sure you want to delete this question paper? This will remove the paper and all associated extracted questions.",
      )
    ) {
      return;
    }

    setDeletingId(paperId);
    setDeleteError(null);
    try {
      await deleteQuestionPaper(paperId);
      await fetchPapers(subject.id);
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : "Failed to delete question paper.");
    } finally {
      setDeletingId(null);
    }
  };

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

      {/* Upload Section */}
      <section className="mt-8 rounded-[10px] border border-sz-border bg-sz-surface p-6">
        <h2 className="font-display mb-4 text-[18px] font-semibold tracking-[-0.01em] text-sz-text-primary">
          Upload Question Paper
        </h2>

        <div className="flex flex-col items-center justify-center rounded-[10px] border border-dashed border-sz-border-strong bg-sz-background/60 p-8">
          <UploadCloud size={34} strokeWidth={1.5} className="mb-4 text-sz-text-muted" />

          <input
            type="file"
            ref={fileInputRef}
            onChange={handleFileSelect}
            accept=".pdf,application/pdf"
            className="hidden"
          />

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={isUploading}
            className="sz-btn-press rounded-lg bg-sz-primary px-4 py-2 text-sm font-semibold text-[#1E1E1C] hover:bg-sz-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
          >
            Browse / Select PDF
          </button>

          <p className="mt-4 text-sm text-sz-text-muted">
            Accepting .pdf question paper files
          </p>
          <p className="mt-1 text-xs text-sz-text-muted opacity-75">
            Exam metadata and questions are extracted automatically
          </p>
        </div>

        {selectedFile && (
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-sz-border bg-sz-background px-4 py-3 sm:flex-nowrap">
            <div className="flex min-w-0 items-center gap-3 overflow-hidden">
              <File size={18} strokeWidth={1.5} className="shrink-0 text-sz-primary" />
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-sz-text-primary">{selectedFile.name}</p>
                <p className="text-xs text-sz-text-muted">
                  {(selectedFile.size / 1024 / 1024).toFixed(2)} MB • {selectedFile.type || "PDF Document"}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleUpload}
              disabled={isUploading}
              className="sz-btn-press flex shrink-0 items-center gap-2 rounded-lg bg-sz-primary px-4 py-2 text-sm font-semibold text-[#1E1E1C] hover:bg-sz-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isUploading ? (
                <>
                  <span className="h-4 w-4 animate-spin rounded-full border-2 border-[#1E1E1C]/30 border-t-[#1E1E1C]"></span>
                  Processing question paper...
                </>
              ) : (
                "Upload"
              )}
            </button>
          </div>
        )}

        {uploadStatus === "success" && (
          <div className="mt-4 flex gap-3 rounded-lg border border-sz-success/30 bg-sz-success/10 p-4 text-sz-success">
            <CheckCircle2 size={18} strokeWidth={1.5} className="shrink-0" />
            <div>
              <p className="text-sm font-medium">Question Paper Added</p>
              <p className="mt-1 text-xs">{uploadMessage}</p>
            </div>
          </div>
        )}

        {uploadStatus === "error" && (
          <div className="mt-4 flex gap-3 rounded-lg border border-sz-danger/30 bg-sz-danger/10 p-4 text-sz-danger">
            <AlertCircle size={18} strokeWidth={1.5} className="shrink-0" />
            <div>
              <p className="text-sm font-medium">Upload Failed</p>
              <p className="mt-1 text-xs">{uploadMessage}</p>
            </div>
          </div>
        )}
      </section>

      <section className="mt-10">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-display text-[18px] font-semibold tracking-[-0.01em] text-sz-text-primary">
            Uploaded Papers
          </h2>
          {!isLoading && !error && (
            <span className="text-xs font-medium text-sz-text-muted">
              {papers.length} {papers.length === 1 ? "Paper" : "Papers"}
            </span>
          )}
        </div>

        {deleteError && (
          <div className="mb-4 flex gap-3 rounded-[10px] border border-sz-danger/30 bg-sz-danger/10 px-4 py-3 text-sm text-sz-danger">
            <AlertCircle size={18} strokeWidth={1.5} className="mt-0.5 shrink-0" />
            <span>{deleteError}</span>
          </div>
        )}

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
              <QuestionPaperCard
                key={paper.id}
                paper={paper}
                subjectId={subject.numeric_id}
                onDelete={handleDelete}
                isDeleting={deletingId === paper.id}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
