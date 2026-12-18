import { API_BASE_URL } from "./config";

/* =========================================================
   Sources
   ========================================================= */

export interface Source {
  id: number;
  document: string;
  slide: number | string;
  subject: string | null;
  module: string | null;
  title: string | null;
}

/* =========================================================
   Chat Session
   ========================================================= */

export interface ChatResponse {
  id: string;
  subject_id: string;
  title: string;
  created_at: string;
  updated_at: string;
}

/* =========================================================
   Chat Message
   ========================================================= */

export interface ChatMessageResponse {
  id: string;
  chat_id: string;
  role: "user" | "assistant";
  content: string;
  created_at: string;

  abstained: boolean | null;
  best_score: number | null;
  relevance_threshold: number | null;
  retrieved_count: number | null;

  sources: Source[];
}

/* =========================================================
   Create Chat
   ========================================================= */

export async function createChat(
  subjectId: string,
  title = "New Chat",
): Promise<ChatResponse> {
  const response = await fetch(
    `${API_BASE_URL}/subjects/${encodeURIComponent(
      subjectId,
    )}/chats`,
    {
      method: "POST",

      headers: {
        "Content-Type": "application/json",
      },

      body: JSON.stringify({
        title,
      }),
    },
  );

  if (!response.ok) {
    let message = "Failed to create chat.";

    try {
      const error = await response.json();

      if (error?.detail) {
        message = error.detail;
      }
    } catch {
      // Keep default message.
    }

    throw new Error(message);
  }

  return response.json();
}

/* =========================================================
   Get Chats For Subject
   ========================================================= */

export async function getChats(
  subjectId: string,
): Promise<ChatResponse[]> {
  const response = await fetch(
    `${API_BASE_URL}/subjects/${encodeURIComponent(
      subjectId,
    )}/chats`,
  );

  if (!response.ok) {
    let message = "Failed to load chats.";

    try {
      const error = await response.json();

      if (error?.detail) {
        message = error.detail;
      }
    } catch {
      // Keep default message.
    }

    throw new Error(message);
  }

  return response.json();
}

/* =========================================================
   Get Specific Chat
   ========================================================= */

export async function getChat(
  chatId: string,
): Promise<ChatResponse> {
  const response = await fetch(
    `${API_BASE_URL}/chats/${encodeURIComponent(
      chatId,
    )}`,
  );

  if (!response.ok) {
    let message = "Failed to load chat.";

    try {
      const error = await response.json();

      if (error?.detail) {
        message = error.detail;
      }
    } catch {
      // Keep default message.
    }

    throw new Error(message);
  }

  return response.json();
}

/* =========================================================
   Delete Chat
   ========================================================= */

export async function deleteChat(
  chatId: string,
): Promise<void> {
  const response = await fetch(
    `${API_BASE_URL}/chats/${encodeURIComponent(
      chatId,
    )}`,
    {
      method: "DELETE",
    },
  );

  if (!response.ok) {
    let message = "Failed to delete chat.";

    try {
      const error = await response.json();

      if (error?.detail) {
        message = error.detail;
      }
    } catch {
      // Keep default message.
    }

    throw new Error(message);
  }
}

/* =========================================================
   Get Chat Messages
   ========================================================= */

export async function getChatMessages(
  chatId: string,
): Promise<ChatMessageResponse[]> {
  const response = await fetch(
    `${API_BASE_URL}/chats/${encodeURIComponent(
      chatId,
    )}/messages`,
  );

  if (!response.ok) {
    let message = "Failed to load chat messages.";

    try {
      const error = await response.json();

      if (error?.detail) {
        message = error.detail;
      }
    } catch {
      // Keep default message.
    }

    throw new Error(message);
  }

  return response.json();
}

export interface StreamChatCallbacks {
  onMeta?: (meta: { abstained: boolean; best_score: number; sources: Source[] }) => void;
  onToken?: (token: string) => void;
}

export async function streamChatMessage(
  chatId: string,
  content: string,
  callbacks: StreamChatCallbacks = {},
): Promise<ChatMessageResponse[]> {
  const response = await fetch(
    `${API_BASE_URL}/chats/${encodeURIComponent(chatId)}/messages/stream`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content }),
    },
  );

  if (!response.ok || !response.body) {
    let message = "Failed to send message.";
    try {
      const error = await response.json();
      if (error?.detail) {
        message = error.detail;
      }
    } catch {
      // Keep default message.
    }
    throw new Error(message);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let finalMessages: ChatMessageResponse[] | null = null;

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line.startsWith("data:")) continue;
      const payloadText = line.slice(5).trim();
      if (!payloadText) continue;

      const event = JSON.parse(payloadText) as
        | { type: "meta"; abstained: boolean; best_score: number; sources: Source[] }
        | { type: "token"; text: string }
        | { type: "done"; messages: ChatMessageResponse[] }
        | { type: "error"; detail: string };

      if (event.type === "meta") {
        callbacks.onMeta?.(event);
      } else if (event.type === "token") {
        callbacks.onToken?.(event.text);
      } else if (event.type === "done") {
        finalMessages = event.messages;
      } else if (event.type === "error") {
        throw new Error(event.detail || "RAG pipeline error.");
      }
    }
  }

  if (!finalMessages) {
    throw new Error("Stream ended before completion.");
  }

  return finalMessages;
}