import { API_BASE_URL } from "./config";

export interface QuizQuestion {
  id: string;
  question_text: string;
  options: Record<string, string>;
}

export interface QuizSession {
  id: string;
  subject_id: string;
  num_questions: number;
  status: string;
  questions: QuizQuestion[];
}

export interface QuizSubmitAnswer {
  question_id: string;
  selected_option: string;
}

export interface QuizSubmitResult {
  question_id: string;
  submitted_option: string | null;
  correct_option: string;
  is_correct: boolean;
  explanation: string;
}

export interface QuizSubmitResponse {
  quiz_id: string;
  score: number;
  total: number;
  percentage: number;
  results: QuizSubmitResult[];
}

async function getErrorMessage(response: Response, fallback: string): Promise<string> {
  try {
    const error: unknown = await response.json();
    if (typeof error === "object" && error !== null && "detail" in error && typeof error.detail === "string") {
      return error.detail;
    }
  } catch {
    // Keep fallback message.
  }
  return fallback;
}

export async function createQuiz(subjectSlug: string, numQuestions: number): Promise<QuizSession> {
  const response = await fetch(`${API_BASE_URL}/subjects/${encodeURIComponent(subjectSlug)}/quizzes`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ num_questions: numQuestions }),
  });

  if (!response.ok) {
    throw new Error(await getErrorMessage(response, "Failed to generate quiz."));
  }

  return (await response.json()) as QuizSession;
}

export async function getQuiz(quizId: string): Promise<QuizSession> {
  const response = await fetch(`${API_BASE_URL}/quizzes/${encodeURIComponent(quizId)}`);

  if (!response.ok) {
    throw new Error(await getErrorMessage(response, "Failed to load quiz."));
  }

  return (await response.json()) as QuizSession;
}

export async function submitQuiz(quizId: string, answers: QuizSubmitAnswer[]): Promise<QuizSubmitResponse> {
  const response = await fetch(`${API_BASE_URL}/quizzes/${encodeURIComponent(quizId)}/submit`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ answers }),
  });

  if (!response.ok) {
    throw new Error(await getErrorMessage(response, "Failed to submit quiz."));
  }

  return (await response.json()) as QuizSubmitResponse;
}
