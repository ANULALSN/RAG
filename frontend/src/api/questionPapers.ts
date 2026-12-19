import { API_BASE_URL } from "./config";

export interface QuestionPaper {
  id: string;
  subject_id: string;
  filename: string;
  display_name: string;
  exam_session: string | null;
  course_code: string | null;
  exam_title: string | null;
  file_type: string;
  status: string;
  page_count: number;
  question_count: number;
  created_at: string;
  updated_at: string;
}

export interface Question {
  id: string;
  question_paper_id: string;
  question_number: number;
  section: string;
  text: string;
  page: number;
  weightage: number | null;
  created_at: string;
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

export async function getQuestionPapers(subjectSlug: string): Promise<QuestionPaper[]> {
  const response = await fetch(`${API_BASE_URL}/subjects/${encodeURIComponent(subjectSlug)}/question-papers`);
  if (!response.ok) {
    throw new Error(await getErrorMessage(response, "Failed to load question papers."));
  }
  return response.json();
}

export async function getQuestionPaper(questionPaperId: string): Promise<QuestionPaper> {
  const response = await fetch(`${API_BASE_URL}/question-papers/${encodeURIComponent(questionPaperId)}`);
  if (!response.ok) {
    throw new Error(await getErrorMessage(response, "Failed to load question paper."));
  }
  return response.json();
}

export async function getQuestionPaperQuestions(questionPaperId: string): Promise<Question[]> {
  const response = await fetch(`${API_BASE_URL}/question-papers/${encodeURIComponent(questionPaperId)}/questions`);
  if (!response.ok) {
    throw new Error(await getErrorMessage(response, "Failed to load questions for this paper."));
  }
  return response.json();
}

export async function uploadQuestionPaper(subjectSlug: string, file: File): Promise<QuestionPaper> {
  const formData = new FormData();
  formData.append("file", file);

  const response = await fetch(`${API_BASE_URL}/subjects/${encodeURIComponent(subjectSlug)}/question-papers`, {
    method: "POST",
    body: formData,
  });

  if (!response.ok) {
    throw new Error(await getErrorMessage(response, "Failed to upload question paper."));
  }

  return response.json();
}

export async function deleteQuestionPaper(questionPaperId: string): Promise<void> {
  const response = await fetch(`${API_BASE_URL}/question-papers/${encodeURIComponent(questionPaperId)}`, {
    method: "DELETE",
  });

  if (!response.ok) {
    throw new Error(await getErrorMessage(response, "Failed to delete question paper."));
  }
}