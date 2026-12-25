"use client";

import { useTranslations } from "next-intl";

import type { Subject } from "@/lib/subjects";
import { cn } from "@/lib/utils";

import { SubjectTag } from "./subject-tag";

interface SubjectFilterProps {
  label: string;
  subjects: Subject[];
  value: string | null;
  onChange: (subjectId: string | null) => void;
}

export function SubjectFilter({ label, subjects, value, onChange }: SubjectFilterProps) {
  const t = useTranslations("common");
  if (subjects.length < 2) return null;
  const options: { id: string | null; content: React.ReactNode }[] = [
    { id: null, content: t("allSubjects") },
    ...subjects.map((subject) => ({ id: subject.id, content: <SubjectTag subject={subject} /> })),
  ];
  return (
    <div role="group" aria-label={label} className="-mx-4 flex gap-1 overflow-x-auto px-4 py-1 md:mx-0 md:flex-wrap md:px-0">
      {options.map((option) => {
        const active = option.id === value;
        return (
          <button
            key={option.id ?? "all"}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(option.id)}
            className="h-11 shrink-0 rounded-md px-2 whitespace-nowrap"
          >
            <span className={cn("px-1", active ? "marked font-semibold" : "text-muted-foreground")}>{option.content}</span>
          </button>
        );
      })}
    </div>
  );
}
