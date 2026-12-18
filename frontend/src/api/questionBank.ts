import { API_BASE_URL } from "./config";

export interface QuestionBankQuestion {
  id: string;
  question_paper_id: string;
  question_number: number;
  section: string;
  text: string;
  page: number;
  weightage: number | null;
  created_at: string;
  exam_session?: string;
}

export interface QuestionBankFilters {
  section?: string;
  exam_session?: string;
  search?: string;
}

async function getErrorMessage(response: Response, fallback: string): Promise<string> {
  try {
    const error: unknown = await response.json();
    if (typeof error === "object" && error !== null && "detail" in error && typeof error.detail === "string") {
      return error.detail;
    }
  } catch {
    // Keep the fallback message.
  }
  return fallback;
}

export async function getQuestionBankQuestions(
  subjectSlug: string,
  filters?: QuestionBankFilters
): Promise<QuestionBankQuestion[]> {
  const url = new URL(
    `${API_BASE_URL}/subjects/${encodeURIComponent(subjectSlug)}/questions`,
    window.location.origin,
  );
  
  if (filters) {
    if (filters.section) {
      url.searchParams.append("section", filters.section);
    }
    if (filters.exam_session) {
      url.searchParams.append("exam_session", filters.exam_session);
    }
    if (filters.search) {
      url.searchParams.append("search", filters.search);
    }
  }

  const response = await fetch(url.toString());
  if (!response.ok) {
    throw new Error(await getErrorMessage(response, "Failed to load questions."));
  }
  return response.json();
}
