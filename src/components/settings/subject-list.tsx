"use client";

import { ChevronRight, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { type FormEvent, useId, useState, useTransition } from "react";
import { toast } from "sonner";

import { deleteSubject, updateSubject } from "@/app/actions/account";
import { addSubject } from "@/app/actions/subjects";
import { Section } from "@/components/shell/page";
import { SubjectTag } from "@/components/subjects/subject-tag";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { COVER_COLORS, coverClass, type Subject } from "@/lib/subjects";
import { cn } from "@/lib/utils";

export function SubjectList({ subjects }: { subjects: Subject[] }) {
  const t = useTranslations("settings");
  const errors = useTranslations("errors");
  const [editing, setEditing] = useState<Subject | null>(null);
  const [name, setName] = useState("");
  const [pending, startTransition] = useTransition();

  function add(event: FormEvent) {
    event.preventDefault();
    if (!name.trim()) return;
    startTransition(async () => {
      const subject = await addSubject(name).catch(() => null);
      if (subject) setName("");
      else toast.error(errors("unknown"));
    });
  }

  return (
    <Section title={t("subjects")}>
      {subjects.length > 0 ? (
        <>
          <p className="-mt-2 mb-3 text-muted-foreground">{t("subjectsHint")}</p>
          <ul className="max-w-md border-y">
            {subjects.map((subject) => (
              <li key={subject.id} className="border-b last:border-b-0">
                <button type="button" className="flex min-h-13 w-full items-center justify-between gap-3 text-left hover:bg-muted" onClick={() => setEditing(subject)}>
                  <SubjectTag subject={subject} />
                  <ChevronRight aria-hidden className="size-4 text-muted-foreground" />
                </button>
              </li>
            ))}
          </ul>
        </>
      ) : null}
      <form className="mt-3 flex max-w-md gap-2" onSubmit={add}>
        <Input aria-label={t("addSubject")} placeholder={t("addSubject")} value={name} maxLength={60} onChange={(event) => setName(event.target.value)} />
        <Button type="submit" variant="outline" size="icon" className="shrink-0" aria-label={t("addSubject")} disabled={pending || !name.trim()}>
          <Plus aria-hidden />
        </Button>
      </form>
      <Sheet open={editing !== null} onOpenChange={(open) => (open ? null : setEditing(null))}>
        <SheetContent side="bottom" aria-describedby={undefined} className="mx-auto max-h-[92dvh] max-w-2xl gap-0 overflow-y-auto rounded-t-xl pb-[env(safe-area-inset-bottom)]">
          <SheetHeader className="pt-5 pb-2">
            <SheetTitle>{t("editSubject")}</SheetTitle>
          </SheetHeader>
          {editing ? <SubjectForm key={editing.id} subject={editing} onDone={() => setEditing(null)} /> : null}
        </SheetContent>
      </Sheet>
    </Section>
  );
}

function SubjectForm({ subject, onDone }: { subject: Subject; onDone: () => void }) {
  const t = useTranslations("settings");
  const common = useTranslations("common");
  const errors = useTranslations("errors");
  const id = useId();
  const [name, setName] = useState(subject.name);
  const [color, setColor] = useState(subject.color);
  const [problem, setProblem] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [pending, startTransition] = useTransition();

  return (
    <form
      className="flex flex-col gap-5 px-4 pb-5"
      onSubmit={(event) => {
        event.preventDefault();
        startTransition(async () => {
          const result = await updateSubject({ id: subject.id, name, color }).catch(() => ({ ok: false, taken: false }));
          if (result.ok) onDone();
          else setProblem(result.taken ? t("nameTaken") : errors("unknown"));
        });
      }}
    >
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-name`}>{common("subject")}</Label>
        <Input
          id={`${id}-name`}
          value={name}
          maxLength={60}
          required
          onChange={(event) => {
            setName(event.target.value);
            setProblem(null);
          }}
        />
      </div>
      <fieldset>
        <legend className="mb-2 font-medium">{t("cover")}</legend>
        <div className="grid grid-cols-8 gap-2 sm:max-w-sm">
          {COVER_COLORS.map((option) => (
            <label key={option} className="cursor-pointer rounded-md has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring">
              <input type="radio" name={`${id}-cover`} value={option} checked={color === option} onChange={() => setColor(option)} className="sr-only" />
              <span className="sr-only">{t(`cover_${option}`)}</span>
              <span
                aria-hidden
                className={cn("block aspect-[3/4] rounded-l-[3px] rounded-r-md", coverClass(option), color === option && "ring-3 ring-foreground ring-offset-2")}
              />
            </label>
          ))}
        </div>
      </fieldset>
      {problem ? (
        <p role="alert" className="text-redpen">
          {problem}
        </p>
      ) : null}
      <div className="flex gap-2">
        <Button type="submit" disabled={pending || !name.trim()}>
          {common("save")}
        </Button>
        <Button type="button" variant="destructive" className="ml-auto" disabled={pending} onClick={() => setAsking(true)}>
          {t("deleteSubject")}
        </Button>
      </div>
      <AlertDialog open={asking} onOpenChange={setAsking}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("deleteSubjectTitle", { name: subject.name })}</AlertDialogTitle>
            <AlertDialogDescription>{t("deleteSubjectBody")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{common("cancel")}</AlertDialogCancel>
            <Button
              type="button"
              variant="destructive"
              disabled={pending}
              onClick={() =>
                startTransition(async () => {
                  const result = await deleteSubject(subject.id).catch(() => ({ ok: false }));
                  if (result.ok) {
                    onDone();
                    return;
                  }
                  setAsking(false);
                  setProblem(errors("unknown"));
                })
              }
            >
              {common("delete")}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </form>
  );
}
