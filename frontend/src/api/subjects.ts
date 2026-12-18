import { API_BASE_URL } from "./config";

export interface Subject {
  id: string;
  numeric_id: number;
  name: string;
  short_name: string;
  is_archived: boolean;
  archived_at: string | null;
  created_at: string | null;
  updated_at: string | null;
}

export interface SubjectCreatePayload {
  name: string;
  short_name?: string;
}

export interface SubjectUpdatePayload {
  name: string;
  short_name?: string;
}

async function parseErrorMessage(response: Response, fallback: string): Promise<string> {
  try {
    const body: unknown = await response.json();
    if (typeof body === "object" && body !== null && "detail" in body) {
      const detail = (body as { detail: unknown }).detail;
      if (typeof detail === "string" && detail.trim()) {
        return detail;
      }
      if (Array.isArray(detail) && detail.length > 0) {
        const first = detail[0];
        if (typeof first === "object" && first !== null && "msg" in first && typeof first.msg === "string") {
          return first.msg;
        }
      }
    }
  } catch {
    // Use status-based fallback below.
  }

  if (response.status === 404) return "Subject not found.";
  if (response.status === 409) return "This subject conflicts with an existing or archived subject.";
  if (response.status === 422) return "Please enter a valid subject name.";
  return fallback;
}

async function requestJson<T>(url: string, options?: RequestInit, fallbackError = "Request failed."): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, options);
  } catch {
    throw new Error("Unable to reach the backend server. Please verify that subZero is running.");
  }

  if (!response.ok) {
    throw new Error(await parseErrorMessage(response, fallbackError));
  }

  return (await response.json()) as T;
}

export async function getSubjects(): Promise<Subject[]> {
  return requestJson<Subject[]>(`${API_BASE_URL}/subjects`, undefined, "Failed to load subjects.");
}

export async function getArchivedSubjects(): Promise<Subject[]> {
  return requestJson<Subject[]>(
    `${API_BASE_URL}/subjects/archived`,
    undefined,
    "Failed to load archived subjects.",
  );
}

export async function createSubject(payload: SubjectCreatePayload): Promise<Subject> {
  return requestJson<Subject>(
    `${API_BASE_URL}/subjects`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    },
    "Failed to create subject.",
  );
}

export async function renameSubject(subjectId: string, payload: SubjectUpdatePayload): Promise<Subject> {
  return requestJson<Subject>(
    `${API_BASE_URL}/subjects/${encodeURIComponent(subjectId)}`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    },
    "Failed to rename subject.",
  );
}

export async function archiveSubject(subjectId: string): Promise<Subject> {
  return requestJson<Subject>(
    `${API_BASE_URL}/subjects/${encodeURIComponent(subjectId)}/archive`,
    { method: "POST" },
    "Failed to archive subject.",
  );
}

export async function restoreSubject(subjectId: string): Promise<Subject> {
  return requestJson<Subject>(
    `${API_BASE_URL}/subjects/${encodeURIComponent(subjectId)}/restore`,
    { method: "POST" },
    "Failed to restore subject.",
  );
}
