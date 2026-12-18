import { createContext, useContext } from "react";

import type {
  Subject,
  SubjectCreatePayload,
  SubjectUpdatePayload,
} from "../api/subjects";

export interface SubjectContextValue {
  subjects: Subject[];
  isLoading: boolean;
  error: string | null;
  refreshSubjects: () => Promise<void>;
  addSubject: (payload: SubjectCreatePayload) => Promise<Subject>;
  editSubject: (subjectId: string, payload: SubjectUpdatePayload) => Promise<Subject>;
  archiveSubjectById: (subjectId: string) => Promise<Subject>;
  restoreSubjectById: (subjectId: string) => Promise<Subject>;
  findSubject: (param: string | undefined) => Subject | undefined;
}

export const SubjectContext = createContext<SubjectContextValue | null>(null);

export function useSubject(): SubjectContextValue {
  const ctx = useContext(SubjectContext);
  if (!ctx) {
    throw new Error("useSubject must be used within a SubjectProvider.");
  }
  return ctx;
}
