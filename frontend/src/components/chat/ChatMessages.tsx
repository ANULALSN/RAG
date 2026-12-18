interface ChatMessageProps {
  role: "user" | "assistant";
  content: string;
  time: string;
  isThinking?: boolean;
}

export default function ChatMessage({
  role,
  content,
  time,
  isThinking = false,
}: ChatMessageProps) {
  const isUser = role === "user";

  if (isUser) {
    return (
      <div className="flex justify-end">
        <div className="max-w-2xl">
          <div className="rounded-2xl rounded-br-sm border border-sz-border bg-sz-surface-secondary px-4 py-2.5 text-[15px] leading-6 text-sz-text-primary">
            <p className="whitespace-pre-line">{content}</p>
          </div>
          <div className="mt-1.5 flex justify-end text-xs text-sz-text-muted">
            <span>{time}</span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex justify-start">
      <div className="max-w-3xl">
        <div
          className={`text-[16px] leading-[1.68] text-sz-text-primary ${
            isThinking ? "text-sz-text-secondary" : ""
          }`}
        >
          <p className="whitespace-pre-line">{content}</p>
        </div>

        <div className="mt-2 flex items-center gap-2 text-xs text-sz-text-muted">
          <span>{time}</span>
        </div>
      </div>
    </div>
  );
}
