"use client";

import { useTranslations } from "next-intl";
import { useId, useState, useTransition } from "react";
import { toast } from "sonner";

import { deleteExam, deletePlanItem, saveExam, savePlanItem } from "@/app/actions/plan";
import { DayPicker, DEFAULT_TIME } from "@/components/coach/day-picker";
import { SubjectPicker } from "@/components/subjects/subject-picker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import type { CoachExam, PlanItem } from "@/lib/coach/types";
import type { Subject } from "@/lib/subjects";

export type PlanEditing = { kind: "exam"; exam: CoachExam | null } | { kind: "item"; item: PlanItem | null };

interface PlanSheetProps {
  editing: PlanEditing | null;
  onClose: () => void;
  subjects: Subject[];
}

/** Add or change an exam or a study session. */
export function PlanSheet({ editing, onClose, subjects }: PlanSheetProps) {
  const t = useTranslations("plan");
  const title = !editing ? "" : editing.kind === "exam" ? t(editing.exam ? "editExam" : "addExam") : t(editing.item ? "editSession" : "addSession");
  return (
    <Sheet open={editing !== null} onOpenChange={(open) => (open ? null : onClose())}>
      <SheetContent side="bottom" aria-describedby={undefined} className="mx-auto max-h-[92dvh] max-w-2xl gap-0 overflow-y-auto rounded-t-xl pb-[env(safe-area-inset-bottom)]">
        <SheetHeader className="pt-5 pb-2">
          <SheetTitle>{title}</SheetTitle>
        </SheetHeader>
        <div className="px-4 pb-5">
          {editing?.kind === "exam" ? <ExamForm key={editing.exam?.id ?? "new"} exam={editing.exam} subjects={subjects} onDone={onClose} /> : null}
          {editing?.kind === "item" ? <ItemForm key={editing.item?.id ?? "new"} item={editing.item} subjects={subjects} onDone={onClose} /> : null}
        </div>
      </SheetContent>
    </Sheet>
  );
}

function useSave(onDone: () => void) {
  const errors = useTranslations("errors");
  const [pending, startTransition] = useTransition();
  const run = (action: () => Promise<{ ok: boolean }>, message: string) =>
    startTransition(async () => {
      const result = await action().catch(() => ({ ok: false }));
      if (!result.ok) {
        toast.error(errors("invalid"));
        return;
      }
      toast(message);
      onDone();
    });
  return { pending, run };
}

function ExamForm({ exam, subjects, onDone }: { exam: CoachExam | null; subjects: Subject[]; onDone: () => void }) {
  const t = useTranslations("plan");
  const common = useTranslations("common");
  const id = useId();
  const [title, setTitle] = useState(exam?.title ?? "");
  const [subjectId, setSubjectId] = useState(exam?.subjectId ?? null);
  const [date, setDate] = useState(exam?.date ?? "");
  const { pending, run } = useSave(onDone);
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        run(() => saveExam({ id: exam?.id ?? null, title, subjectId, date }), t("saved"));
      }}
    >
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-title`}>{t("examTitle")}</Label>
        <Input id={`${id}-title`} value={title} maxLength={120} required placeholder={t("examPlaceholder")} onChange={(event) => setTitle(event.target.value)} />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-date`}>{t("examDate")}</Label>
        <Input id={`${id}-date`} type="date" value={date} required onChange={(event) => setDate(event.target.value)} className="w-48" />
      </div>
      <SubjectPicker subjects={subjects} value={subjectId} onChange={setSubjectId} />
      <div className="mt-1 flex gap-2">
        <Button type="submit" disabled={pending || !title.trim() || !date}>
          {common("save")}
        </Button>
        {exam ? (
          <Button type="button" variant="destructive" className="ml-auto" disabled={pending} onClick={() => run(() => deleteExam(exam.id), t("deleted"))}>
            {common("delete")}
          </Button>
        ) : null}
      </div>
    </form>
  );
}

function ItemForm({ item, subjects, onDone }: { item: PlanItem | null; subjects: Subject[]; onDone: () => void }) {
  const t = useTranslations("plan");
  const common = useTranslations("common");
  const id = useId();
  const [topic, setTopic] = useState(item?.topic ?? "");
  const [subjectId, setSubjectId] = useState(item?.subjectId ?? null);
  const [date, setDate] = useState(item?.date ?? null);
  const [time, setTime] = useState(item?.time ?? DEFAULT_TIME);
  const { pending, run } = useSave(onDone);
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        run(() => savePlanItem({ id: item?.id ?? null, topic, subjectId, date, time: date ? time : null }), t("saved"));
      }}
    >
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-topic`}>{t("topic")}</Label>
        <Input id={`${id}-topic`} value={topic} maxLength={200} required onChange={(event) => setTopic(event.target.value)} />
      </div>
      <SubjectPicker subjects={subjects} value={subjectId} onChange={setSubjectId} />
      <DayPicker date={date} time={time} onDate={setDate} onTime={setTime} />
      <div className="mt-1 flex gap-2">
        <Button type="submit" disabled={pending || !topic.trim()}>
          {common("save")}
        </Button>
        {item ? (
          <Button type="button" variant="destructive" className="ml-auto" disabled={pending} onClick={() => run(() => deletePlanItem(item.id), t("deleted"))}>
            {common("delete")}
          </Button>
        ) : null}
      </div>
    </form>
  );
}
