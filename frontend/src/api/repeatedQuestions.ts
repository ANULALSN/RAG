import { API_BASE_URL } from "./config";

export interface RepeatedQuestionPaperRef {
  id: string;
  display_name: string;
  exam_session: string;
}

export interface RepeatedQuestionRef {
  id: string;
  number: number;
  text: string;
}

export interface RepeatedQuestionPairResponse {
  source_paper: RepeatedQuestionPaperRef;
  comparison_paper: RepeatedQuestionPaperRef;
  similarity_score: number;
  source_question: RepeatedQuestionRef;
  comparison_question: RepeatedQuestionRef;
}

export async function getRepeatedQuestions(
  subjectSlug: string,
): Promise<RepeatedQuestionPairResponse[]> {
  const response = await fetch(
    `${API_BASE_URL}/subjects/${encodeURIComponent(
      subjectSlug,
    )}/repeated-questions`,
  );

  if (!response.ok) {
    let message = "Failed to load repeated questions.";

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
