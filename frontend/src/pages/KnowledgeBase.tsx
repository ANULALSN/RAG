import { useEffect, useState, useRef } from "react";
import { UploadCloud, File, Trash2, CheckCircle2, AlertCircle } from "lucide-react";
import { Link, useParams } from "react-router-dom";

import { uploadMaterial, getMaterials, deleteMaterial, type Material } from "../api/materials";
import { useSubject } from "../context/useSubject";

export default function KnowledgeBase() {
  const { subjectId } = useParams();
  const { findSubject, isLoading: isSubjectsLoading } = useSubject();
  const subject = findSubject(subjectId);

  const [materials, setMaterials] = useState<Material[]>([]);
  const [isListLoading, setIsListLoading] = useState(true);
  const [listError, setListError] = useState<string | null>(null);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadStatus, setUploadStatus] = useState<"idle" | "success" | "error">("idle");
  const [uploadMessage, setUploadMessage] = useState<string | null>(null);
  
  const fileInputRef = useRef<HTMLInputElement>(null);

  const fetchMaterials = async (slug: string) => {
    try {
      setIsListLoading(true);
      setListError(null);
      const results = await getMaterials(slug);
      setMaterials(results);
    } catch (err) {
      setListError(err instanceof Error ? err.message : "Failed to load materials.");
    } finally {
      setIsListLoading(false);
    }
  };

  useEffect(() => {
    if (!subject) return;
    let cancelled = false;

    const load = async () => {
      try {
        setIsListLoading(true);
        setListError(null);
        const results = await getMaterials(subject.id);
        if (!cancelled) {
          setMaterials(results);
        }
      } catch (err) {
        if (!cancelled) {
          setListError(err instanceof Error ? err.message : "Failed to load materials.");
        }
      } finally {
        if (!cancelled) {
          setIsListLoading(false);
        }
      }
    };

    void load();

    return () => {
      cancelled = true;
    };
  }, [subject]);

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      setSelectedFile(e.target.files[0]);
      setUploadStatus("idle");
      setUploadMessage(null);
    }
  };

  const handleUpload = async () => {
    if (!subject || !selectedFile) return;

    setIsUploading(true);
    setUploadStatus("idle");
    setUploadMessage(null);

    try {
      await uploadMaterial(subject.id, selectedFile);
      setUploadStatus("success");
      setUploadMessage("Material is now indexed and available to the subject's RAG/chat.");
      setSelectedFile(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
      
      // Refresh the materials list
      await fetchMaterials(subject.id);
    } catch (err) {
      setUploadStatus("error");
      setUploadMessage(err instanceof Error ? err.message : "Failed to upload material.");
    } finally {
      setIsUploading(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!subject || !confirm("Are you sure you want to delete this material?")) return;
    
    try {
      await deleteMaterial(id);
      await fetchMaterials(subject.id);
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed to delete material.");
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
          <span className="text-sz-text-secondary">Knowledge Base</span>
        </div>

        <h1 className="font-display mt-2 text-[30px] font-bold leading-tight tracking-[-0.02em] text-sz-text-primary sm:text-[32px]">
          Knowledge Base
        </h1>

        <p className="mt-2 text-sm text-sz-text-secondary">
          Add study material to this subject&apos;s knowledge base.
        </p>
      </header>

      {/* Upload Section */}
      <section className="mt-8 rounded-[10px] border border-sz-border bg-sz-surface p-6">
        <h2 className="font-display mb-4 text-[18px] font-semibold tracking-[-0.01em] text-sz-text-primary">
          Upload Material
        </h2>
        
        <div className="flex flex-col items-center justify-center rounded-[10px] border border-dashed border-sz-border-strong bg-sz-background/60 p-8">
          <UploadCloud size={34} strokeWidth={1.5} className="mb-4 text-sz-text-muted" />
          
          <input 
            type="file" 
            ref={fileInputRef}
            onChange={handleFileSelect}
            accept=".pptx,application/vnd.openxmlformats-officedocument.presentationml.presentation"
            className="hidden" 
          />
          
          <button 
            onClick={() => fileInputRef.current?.click()}
            disabled={isUploading}
            className="sz-btn-press rounded-lg bg-sz-primary px-4 py-2 text-sm font-semibold text-[#1E1E1C] hover:bg-sz-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
          >
            Browse / Select File
          </button>
          
          <p className="mt-4 text-sm text-sz-text-muted">
            Currently accepting only .pptx files
          </p>
          <p className="mt-1 text-xs text-sz-text-muted opacity-75">
            PDF/DOCX are NOT supported yet
          </p>
        </div>

        {selectedFile && (
          <div className="mt-5 flex items-center justify-between rounded-lg border border-sz-border bg-sz-background px-4 py-3">
            <div className="flex items-center gap-3 overflow-hidden">
              <File size={18} strokeWidth={1.5} className="shrink-0 text-sz-primary" />
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-sz-text-primary">{selectedFile.name}</p>
                <p className="text-xs text-sz-text-muted">
                  {(selectedFile.size / 1024 / 1024).toFixed(2)} MB • {selectedFile.type || "PPTX Document"}
                </p>
              </div>
            </div>
            <button 
              onClick={handleUpload}
              disabled={isUploading}
              className="sz-btn-press ml-4 flex shrink-0 items-center gap-2 rounded-lg bg-sz-primary px-4 py-2 text-sm font-semibold text-[#1E1E1C] hover:bg-sz-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isUploading ? (
                <>
                  <span className="h-4 w-4 animate-spin rounded-full border-2 border-[#1E1E1C]/30 border-t-[#1E1E1C]"></span>
                  Processing material...
                </>
              ) : "Upload"}
            </button>
          </div>
        )}

        {uploadStatus === "success" && (
          <div className="mt-4 flex gap-3 rounded-lg border border-sz-success/30 bg-sz-success/10 p-4 text-sz-success">
            <CheckCircle2 size={18} strokeWidth={1.5} className="shrink-0" />
            <div>
              <p className="text-sm font-medium">Added to Knowledge</p>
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

      {/* Existing Indexed Knowledge */}
      <section className="mt-10">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-display text-[18px] font-semibold tracking-[-0.01em] text-sz-text-primary">
            Indexed Knowledge
          </h2>
          {!isListLoading && !listError && (
             <span className="text-xs font-medium text-sz-text-muted">
                {materials.length} Materials
             </span>
          )}
        </div>

        {isListLoading ? (
          <p className="text-sm text-sz-text-muted">Loading materials...</p>
        ) : listError ? (
          <div className="rounded-[10px] border border-sz-danger/30 bg-sz-danger/10 px-4 py-3 text-sm text-sz-danger">
            {listError}
          </div>
        ) : materials.length === 0 ? (
          <div className="rounded-[10px] border border-dashed border-sz-border bg-sz-surface/40 p-8 text-center">
             <p className="text-sm text-sz-text-muted">Empty knowledge base. Upload materials above to add them.</p>
          </div>
        ) : (
          <div className="space-y-3">
            {materials.map((material) => (
              <div key={material.id} className="flex items-center justify-between rounded-[10px] border border-sz-border bg-sz-surface p-4 transition-colors duration-150 hover:border-sz-border-strong">
                <div className="flex items-center gap-3 overflow-hidden">
                  <File size={17} strokeWidth={1.5} className="shrink-0 text-sz-text-muted" />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-sz-text-primary">
                      {material.display_name || material.filename || material.id}
                    </p>
                    <div className="mt-1 flex items-center gap-2">
                      {material.status && (
                        <span className="inline-flex items-center rounded-md bg-sz-surface-secondary px-2 py-0.5 text-xs font-medium capitalize text-sz-text-secondary">
                          {material.status}
                        </span>
                      )}
                      {material.created_at && (
                        <span className="text-xs text-sz-text-muted">
                          {new Date(material.created_at).toLocaleDateString()}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
                
                <button
                  onClick={() => handleDelete(material.id)}
                  className="sz-btn-press ml-4 rounded-lg p-2 text-sz-text-muted hover:bg-sz-danger/10 hover:text-sz-danger"
                  aria-label="Delete material"
                >
                  <Trash2 size={17} strokeWidth={1.5} />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
