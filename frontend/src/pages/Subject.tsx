import { useEffect, useState } from "react";
import { ArrowRight } from "lucide-react";
import { Link, useParams } from "react-router-dom";
import { getMaterials } from "../api/materials";
import { getQuestionBankQuestions } from "../api/questionBank";
import { getQuestionPapers } from "../api/questionPapers";
import { useSubject } from "../context/useSubject";

interface StatCardProps {
  label: string;
  value: string;
  description: string;
}

function StatCard({ label, value, description }: StatCardProps) {
  return (
    <div className="rounded-[10px] border border-sz-border bg-sz-surface p-5 transition-colors duration-150 hover:border-sz-border-strong">
      <p className="text-xs font-medium text-sz-text-muted">{label}</p>
      <p className="font-display mt-2 text-[28px] font-bold leading-none tracking-[-0.02em] text-sz-text-primary">
        {value}
      </p>
      <p className="mt-2 text-xs text-sz-text-secondary">{description}</p>
    </div>
  );
}

interface ActionRowCardProps {
  to: string;
  title: string;
  description: string;
}

function ActionRowCard({ to, title, description }: ActionRowCardProps) {
  return (
    <Link
      to={to}
      className="group flex w-full items-center justify-between gap-4 rounded-[10px] border border-sz-border bg-sz-surface px-5 py-4 text-left transition-colors duration-150 hover:border-sz-border-strong hover:bg-sz-surface-secondary"
    >
      <div className="min-w-0 flex-1">
        <p className="text-[15px] font-semibold text-sz-text-primary">{title}</p>
        <p className="mt-0.5 text-sm text-sz-text-secondary">{description}</p>
      </div>
      <ArrowRight
        size={16}
        strokeWidth={1.5}
        className="shrink-0 text-sz-text-muted transition-transform duration-150 group-hover:translate-x-1 group-hover:text-sz-primary"
      />
    </Link>
  );
}

function SectionHeader({ title }: { title: string }) {
  return (
    <div className="mb-3 flex items-center justify-between">
      <h2 className="font-display text-[18px] font-semibold tracking-[-0.01em] text-sz-text-primary">
        {title}
      </h2>
    </div>
  );
}

export default function Subject() {
  const { subjectId } = useParams();
  const { findSubject, isLoading: isSubjectsLoading } = useSubject();

  const subject = findSubject(subjectId);

  const [materialsCount, setMaterialsCount] = useState<number | null>(null);
  const [papersCount, setPapersCount] = useState<number | null>(null);
  const [questionsCount, setQuestionsCount] = useState<number | null>(null);

  useEffect(() => {
    if (!subject) return;
    let cancelled = false;

    const loadStats = async () => {
      const [materialsRes, papersRes, questionsRes] = await Promise.allSettled([
        getMaterials(subject.id),
        getQuestionPapers(subject.id),
        getQuestionBankQuestions(subject.id),
      ]);

      if (cancelled) return;

      if (materialsRes.status === "fulfilled") {
        setMaterialsCount(materialsRes.value.length);
      }
      if (papersRes.status === "fulfilled") {
        setPapersCount(papersRes.value.length);
      }
      if (questionsRes.status === "fulfilled") {
        setQuestionsCount(questionsRes.value.length);
      }
    };

    void loadStats();

    return () => {
      cancelled = true;
    };
  }, [subject]);

  if (isSubjectsLoading) {
    return (
      <div className="flex min-h-full items-center justify-center p-6">
        <p className="text-sm text-sz-text-muted">Loading subject...</p>
      </div>
    );
  }

  if (!subject) {
    return (
      <div className="flex min-h-full items-center justify-center p-6">
        <div className="text-center">
          <h1 className="font-display text-xl font-bold text-sz-text-primary">
            Subject not found
          </h1>
          <p className="mt-2 text-sm text-sz-text-secondary">
            The subject you&apos;re looking for doesn&apos;t exist.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="sz-page-enter mx-auto max-w-7xl p-6 lg:p-8">
      {/* Header */}
      <header>
        <div className="flex items-center gap-2 text-xs font-medium text-sz-text-muted">
          <Link to="/" className="transition-colors hover:text-sz-primary">
            Subjects
          </Link>
          <span>/</span>
          <span className="text-sz-text-secondary">{subject.short_name}</span>
        </div>

        <h1 className="font-display mt-2 text-[30px] font-bold leading-tight tracking-[-0.02em] text-sz-text-primary sm:text-[32px]">
          {subject.name}
        </h1>

        <p className="mt-2 text-sm text-sz-text-secondary">
          Ask anything about your study materials.
        </p>
      </header>

      {/* Statistics */}
      <section className="mt-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Materials"
          value={materialsCount !== null ? String(materialsCount) : "—"}
          description="Indexed Documents"
        />

        <StatCard
          label="Question Papers"
          value={papersCount !== null ? String(papersCount) : "—"}
          description="Uploaded Papers"
        />

        <StatCard
          label="Questions"
          value={questionsCount !== null ? String(questionsCount) : "—"}
          description="In Question Bank"
        />

        <StatCard
          label="Quiz Mode"
          value="MCQ"
          description="Practice From Slides"
        />
      </section>

      {/* Knowledge Base */}
      <section className="mt-10">
        <SectionHeader title="Knowledge Base" />
        <ActionRowCard
          to={`/subjects/${subject.numeric_id}/knowledge`}
          title="Add to Knowledge"
          description="Upload study material to the subject's knowledge base"
        />
      </section>

      {/* Continue Studying */}
      <section className="mt-8">
        <SectionHeader title="Continue Studying" />
        <ActionRowCard
          to={`/subjects/${subject.numeric_id}/chat`}
          title="Open Subject Chat"
          description="Ask questions grounded in your course materials"
        />
      </section>

      {/* Question Bank */}
      <section className="mt-8">
        <SectionHeader title="Question Bank" />
        <ActionRowCard
          to={`/subjects/${subject.numeric_id}/question-bank`}
          title="Question Bank"
          description="Browse and search all questions"
        />
      </section>

      {/* Question Papers */}
      <section className="mt-8">
        <SectionHeader title="Question Papers" />
        <ActionRowCard
          to={`/subjects/${subject.numeric_id}/question-papers`}
          title="View question papers"
          description="Browse previous examination papers for this subject"
        />
      </section>

      {/* Exam Intelligence */}
      <section className="mt-8">
        <SectionHeader title="Exam Intelligence" />
        <ActionRowCard
          to={`/subjects/${subject.numeric_id}/exam-intelligence`}
          title="Explore exam intelligence"
          description="Review evidence from previous examination papers"
        />
      </section>

      {/* Quiz Mode */}
      <section className="mt-8">
        <SectionHeader title="Quiz Mode" />
        <ActionRowCard
          to={`/subjects/${subject.numeric_id}/quiz`}
          title="Practice with a quiz"
          description="Generate MCQs grounded in your course materials"
        />
      </section>

      {/* Repeated Questions */}
      <section className="mt-8 pb-10">
        <SectionHeader title="Repeated Questions" />
        <ActionRowCard
          to={`/subjects/${subject.numeric_id}/repeated-questions`}
          title="View repeated questions"
          description="Compare similar questions across exam papers"
        />
      </section>
    </div>
  );
}
