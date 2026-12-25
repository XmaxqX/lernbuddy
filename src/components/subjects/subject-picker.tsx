"use client";

import { useTranslations } from "next-intl";
import { useId, useState, useTransition } from "react";
import { toast } from "sonner";

import { addSubject } from "@/app/actions/subjects";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { Subject } from "@/lib/subjects";
import { cn } from "@/lib/utils";

import { SubjectTag } from "./subject-tag";

const NONE = "none";
const NEW = "new";

interface SubjectPickerProps {
  subjects: Subject[];
  value: string | null;
  onChange: (subjectId: string | null) => void;
  className?: string;
}

/** Choose a subject, or add one without leaving the form. */
export function SubjectPicker({ subjects, value, onChange, className }: SubjectPickerProps) {
  const t = useTranslations("library");
  const common = useTranslations("common");
  const errors = useTranslations("errors");
  const id = useId();
  const [added, setAdded] = useState<Subject[]>([]);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [pending, startTransition] = useTransition();
  const options = [...subjects, ...added.filter((extra) => !subjects.some((subject) => subject.id === extra.id))];

  function add() {
    if (!name.trim()) return;
    startTransition(async () => {
      const subject = await addSubject(name).catch(() => null);
      if (!subject) {
        toast.error(errors("unknown"));
        return;
      }
      setAdded((list) => [...list, subject]);
      onChange(subject.id);
      setAdding(false);
      setName("");
    });
  }

  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <Label htmlFor={id}>{common("subject")}</Label>
      {adding ? (
        <div className="flex gap-2">
          <Input
            id={id}
            autoFocus
            value={name}
            maxLength={60}
            placeholder={t("newSubjectName")}
            onChange={(event) => setName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                add();
              }
              if (event.key === "Escape") {
                event.stopPropagation();
                setAdding(false);
              }
            }}
          />
          <Button type="button" variant="outline" onClick={add} disabled={pending || !name.trim()}>
            {t("addSubject")}
          </Button>
        </div>
      ) : (
        <Select
          value={value ?? NONE}
          onValueChange={(next) => {
            if (next === NEW) setAdding(true);
            else onChange(next === NONE ? null : next);
          }}
        >
          <SelectTrigger id={id} className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent position="popper">
            <SelectItem value={NONE}>{common("noSubject")}</SelectItem>
            {options.map((subject) => (
              <SelectItem key={subject.id} value={subject.id}>
                <SubjectTag subject={subject} />
              </SelectItem>
            ))}
            <SelectItem value={NEW}>{t("newSubject")}</SelectItem>
          </SelectContent>
        </Select>
      )}
    </div>
  );
}
