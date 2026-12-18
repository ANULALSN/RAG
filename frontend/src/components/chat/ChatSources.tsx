import { FileText } from "lucide-react";
import type { Source } from "../../api/chat";

interface ChatSourcesProps {
  sources: Source[];
  relevance: number;
}

export default function ChatSources({
  sources,
  relevance,
}: ChatSourcesProps) {
  if (sources.length === 0) {
    return null;
  }

  const clampedPct = Math.round(
    Math.min(Math.max(relevance * 100, 0), 100),
  );

  return (
    <div className="mt-4 border-t border-sz-border/80 pt-3.5">
      {/* Header */}
      <div className="mb-2.5 flex items-center justify-between gap-4">
        <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-sz-text-muted">
          Sources · {sources.length}
        </span>

        <span className="text-xs text-sz-text-muted">
          Retrieval relevance: <span className="text-sz-text-secondary">{clampedPct}%</span>
        </span>
      </div>

      {/* Compact Source Cards */}
      <div className="grid gap-2 sm:grid-cols-2">
        {sources.map((source) => (
          <div
            key={source.id}
            className="rounded-lg border border-sz-border bg-sz-surface px-3 py-2.5 transition-colors duration-150 hover:border-sz-border-strong"
          >
            <div className="flex items-start gap-2.5">
              <FileText
                size={14}
                strokeWidth={1.5}
                className="mt-0.5 shrink-0 text-sz-text-muted"
              />

              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-medium text-sz-text-primary">
                  {source.document}
                </p>

                {source.title && (
                  <p className="mt-0.5 truncate text-[11px] text-sz-text-secondary">
                    {source.title}
                  </p>
                )}

                <p className="mt-0.5 text-[11px] text-sz-text-muted">
                  {source.module ? `${source.module} · ` : ""}
                  Slide {source.slide}
                </p>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
