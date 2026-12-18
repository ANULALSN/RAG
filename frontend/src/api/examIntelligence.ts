import type { QuestionPaper } from "./questionPapers";
import type { RepeatedQuestionPairResponse } from "./repeatedQuestions";

import { API_BASE_URL } from "./config";

export type { QuestionPaper, RepeatedQuestionPairResponse };

export interface QuestionPaperOverviewSection {
  available_questions: number;
  answerable_questions: number | null;
  weightage_per_question: number | null;
  section_weightage: number;
  marks_per_weightage: number;
  section_marks: number;
}

export interface QuestionPaperOverview {
  question_paper_id: string;
  available_question_count: number;
  maximum_weightage: number;
  marks_per_weightage: number;
  maximum_marks: number;
  sections: Record<string, QuestionPaperOverviewSection>;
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

export async function getQuestionPaperOverview(paperId: string): Promise<QuestionPaperOverview> {
  const response = await fetch(`${API_BASE_URL}/question-papers/${encodeURIComponent(paperId)}/overview`);
  if (!response.ok) {
    throw new Error(await getErrorMessage(response, "Failed to load paper structure."));
  }
  return response.json();
}