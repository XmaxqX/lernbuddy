"use client";

import { Pencil, Plus } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useOptimistic, useState, useTransition } from "react";
import { toast } from "sonner";

import { declineSuggestion, savePlanItem, setPlanItemStatus } from "@/app/actions/plan";
import { dayName, shortDay } from "@/components/coach/day-name";
import { MarginList, MarginRow, Section } from "@/components/shell/page";
import { SubjectTag } from "@/components/subjects/subject-tag";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import type { CoachExam, PlanItem, Suggestion } from "@/lib/coach/types";
import { daysUntil } from "@/lib/dates";
import type { Subject } from "@/lib/subjects";
import { cn } from "@/lib/utils";

import { type PlanEditing, PlanSheet } from "./plan-sheet";

interface PlanViewProps {
  today: string;
  exams: CoachExam[];
  items: PlanItem[];
  suggestions: Suggestion[];
  subjects: Subject[];
}

export function PlanView({ today, exams, items, suggestions, subjects }: PlanViewProps) {
  const t = useTranslations("plan");
  const format = useFormatter();
  const [editing, setEditing] = useState<PlanEditing | null>(null);
  const subjectOf = (id: string | null) => subjects.find((subject) => subject.id === id);
  const planned = items.filter((item) => item.status === "planned");
  const done = items.filter((item) => item.status === "done" && daysUntil(today, item.updated) <= 14);

  return (
    <>
      <Section title={t("exams")} action={<AddButton label={t("addExam")} onClick={() => setEditing({ kind: "exam", exam: null })} />}>
        {exams.length === 0 ? (
          <p className="text-muted-foreground">{t("noExams")}</p>
        ) : (
          <MarginList>
            {exams.map((exam) => {
              const subject = subjectOf(exam.subjectId);
              return (
                <MarginRow key={exam.id} margin={<span className="font-medium text-redpen">{shortDay(exam.date, format)}</span>}>
                  <div className="flex items-start gap-1">
                    <div className="min-w-0 flex-1">
                      <p className="font-medium wrap-anywhere">{exam.title}</p>
                      <p className="flex flex-wrap gap-x-3 text-sm text-muted-foreground">
                        {subject ? <SubjectTag subject={subject} /> : null}
                        {t("inDays", { count: daysUntil(exam.date, today) })}
                      </p>
                    </div>
                    <EditButton label={`${t("editExam")}: ${exam.title}`} onClick={() => setEditing({ kind: "exam", exam })} />
                  </div>
                </MarginRow>
              );
            })}
          </MarginList>
        )}
      </Section>

      <Section title={t("sessions")} action={<AddButton label={t("addSession")} onClick={() => setEditing({ kind: "item", item: null })} />}>
        {planned.length === 0 ? (
          <p className="text-muted-foreground">{t("noSessions")}</p>
        ) : (
          <MarginList>
            {planned.map((item) => (
              <ItemRow key={item.id} item={item} today={today} subject={subjectOf(item.subjectId)} onEdit={() => setEditing({ kind: "item", item })} />
            ))}
          </MarginList>
        )}
      </Section>

      <Section title={t("suggestions")}>
        {suggestions.length === 0 ? (
          <p className="max-w-xl text-muted-foreground">{t("noSuggestions")}</p>
        ) : (
          <>
            <p className="-mt-2 mb-3 text-muted-foreground">{t("suggestionsIntro")}</p>
            <MarginList>
              {suggestions.map((suggestion) => (
                <SuggestionRow
                  key={`${suggestion.subjectId}${suggestion.topic}`}
                  suggestion={suggestion}
                  today={today}
                  subject={subjectOf(suggestion.subjectId)}
                  exam={exams.find((exam) => exam.id === suggestion.examId)}
                />
              ))}
            </MarginList>
          </>
        )}
      </Section>

      {done.length > 0 ? (
        <Section title={t("recentlyDone")}>
          <MarginList>
            {done.map((item) => (
              <ItemRow key={item.id} item={item} today={today} subject={subjectOf(item.subjectId)} onEdit={() => setEditing({ kind: "item", item })} />
            ))}
          </MarginList>
        </Section>
      ) : null}

      <PlanSheet editing={editing} onClose={() => setEditing(null)} subjects={subjects} />
    </>
  );
}

function ItemRow({ item, today, subject, onEdit }: { item: PlanItem; today: string; subject: Subject | undefined; onEdit: () => void }) {
  const t = useTranslations("plan");
  const errors = useTranslations("errors");
  const format = useFormatter();
  const [, startTransition] = useTransition();
  const [done, setDone] = useOptimistic(item.status === "done");
  const overdue = !done && item.date !== null && item.date < today;
  return (
    <MarginRow
      margin={
        <span className={cn(overdue && "font-medium text-redpen")}>
          {item.date ? shortDay(item.date, format) : t("noDate")}
          {overdue ? <span className="block">{t("overdue")}</span> : null}
        </span>
      }
    >
      <div className="flex items-start gap-3">
        <span className="grid h-6 place-items-center">
          <Checkbox
            checked={done}
            aria-label={t(done ? "markOpen" : "markDone", { topic: item.topic })}
            onCheckedChange={(checked) =>
              startTransition(async () => {
                setDone(checked === true);
                const result = await setPlanItemStatus(item.id, checked === true ? "done" : "planned").catch(() => ({ ok: false }));
                if (!result.ok) toast.error(errors("unknown"));
              })
            }
          />
        </span>
        <div className="min-w-0 flex-1">
          <p className={cn("font-medium wrap-anywhere", done && "text-muted-foreground line-through decoration-1")}>{item.topic}</p>
          <p className="flex flex-wrap gap-x-3 text-sm text-muted-foreground">
            {subject ? <SubjectTag subject={subject} /> : null}
            {item.time}
          </p>
        </div>
        <EditButton label={`${t("editSession")}: ${item.topic}`} onClick={onEdit} />
      </div>
    </MarginRow>
  );
}

interface SuggestionRowProps {
  suggestion: Suggestion;
  today: string;
  subject: Subject | undefined;
  exam: CoachExam | undefined;
}

function SuggestionRow({ suggestion, today, subject, exam }: SuggestionRowProps) {
  const t = useTranslations("plan");
  const coach = useTranslations("coach");
  const errors = useTranslations("errors");
  const format = useFormatter();
  const [pending, startTransition] = useTransition();
  const { topic, subjectId, examId, date, reason } = suggestion;
  const run = (action: () => Promise<{ ok: boolean }>, message?: string) =>
    startTransition(async () => {
      const result = await action().catch(() => ({ ok: false }));
      if (!result.ok) toast.error(errors("unknown"));
      else if (message) toast(message);
    });
  return (
    <MarginRow margin={shortDay(date, format)}>
      <p className="font-medium wrap-anywhere">{topic}</p>
      <p className="flex flex-wrap gap-x-3 text-sm text-muted-foreground">
        {subject ? <SubjectTag subject={subject} /> : null}
        {reason !== "exam" ? t(`reason_${reason}`) : exam ? coach("nextExam", { exam: exam.title, when: dayName(exam.date, today, coach, format) }) : null}
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        <Button
          size="sm"
          disabled={pending}
          aria-label={`${t("accept")}: ${topic}`}
          onClick={() => run(() => savePlanItem({ id: null, topic, subjectId, examId, date, time: null, reason }), t("accepted"))}
        >
          {t("accept")}
        </Button>
        <Button size="sm" variant="ghost" disabled={pending} aria-label={`${t("decline")}: ${topic}`} onClick={() => run(() => declineSuggestion({ topic, subjectId, reason }))}>
          {t("decline")}
        </Button>
      </div>
    </MarginRow>
  );
}

function AddButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <Button variant="outline" size="sm" onClick={onClick}>
      <Plus aria-hidden />
      {label}
    </Button>
  );
}

function EditButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <Button variant="ghost" size="icon" aria-label={label} className="-my-2 -mr-2 text-muted-foreground" onClick={onClick}>
      <Pencil aria-hidden />
    </Button>
  );
}
