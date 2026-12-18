import { useCallback, useEffect, useMemo, useState } from "react";

import {
  archiveSubject,
  createSubject,
  getSubjects,
  renameSubject,
  restoreSubject,
  type Subject,
  type SubjectCreatePayload,
  type SubjectUpdatePayload,
} from "../api/subjects";
import { SubjectContext, type SubjectContextValue } from "./useSubject";

export function SubjectProvider({ children }: { children: React.ReactNode }) {
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const refreshSubjects = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const data = await getSubjects();
      setSubjects(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load subjects.");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    getSubjects()
      .then((data) => {
        if (!cancelled) {
          setSubjects(data);
          setError(null);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load subjects.");
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const addSubject = useCallback(async (payload: SubjectCreatePayload) => {
    const created = await createSubject(payload);
    setSubjects((prev) => [...prev, created].sort((a, b) => a.numeric_id - b.numeric_id));
    return created;
  }, []);

  const editSubject = useCallback(async (subjectId: string, payload: SubjectUpdatePayload) => {
    const updated = await renameSubject(subjectId, payload);
    setSubjects((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
    return updated;
  }, []);

  const archiveSubjectById = useCallback(async (subjectId: string) => {
    const archived = await archiveSubject(subjectId);
    setSubjects((prev) => prev.filter((s) => s.id !== archived.id));
    return archived;
  }, []);

  const restoreSubjectById = useCallback(async (subjectId: string) => {
    const restored = await restoreSubject(subjectId);
    setSubjects((prev) => {
      if (prev.some((s) => s.id === restored.id)) {
        return prev.map((s) => (s.id === restored.id ? restored : s));
      }
      return [...prev, restored].sort((a, b) => a.numeric_id - b.numeric_id);
    });
    return restored;
  }, []);

  const findSubject = useCallback(
    (param: string | undefined): Subject | undefined => {
      if (!param) return undefined;
      return subjects.find((item) => String(item.numeric_id) === param || item.id === param);
    },
    [subjects],
  );

  const value = useMemo<SubjectContextValue>(
    () => ({
      subjects,
      isLoading,
      error,
      refreshSubjects,
      addSubject,
      editSubject,
      archiveSubjectById,
      restoreSubjectById,
      findSubject,
    }),
    [
      subjects,
      isLoading,
      error,
      refreshSubjects,
      addSubject,
      editSubject,
      archiveSubjectById,
      restoreSubjectById,
      findSubject,
    ],
  );

  return <SubjectContext.Provider value={value}>{children}</SubjectContext.Provider>;
}
