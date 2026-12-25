"use client";

import { useTranslations } from "next-intl";
import { useId, useState, useTransition } from "react";
import { toast } from "sonner";

import { deleteCard, deleteNote, saveCard, saveNote, setNoteResolved } from "@/app/actions/notes";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import type { CardView, NoteView } from "@/lib/data/notes";

interface Place {
  subjectId: string | null;
  topic: string;
}

export type Editing = { kind: "note"; note: NoteView | null } | { kind: "card"; card: CardView | null };

interface NoteSheetProps extends Place {
  editing: Editing | null;
  onClose: () => void;
}

/** Edit or write a note or a flashcard. */
export function NoteSheet({ editing, onClose, ...place }: NoteSheetProps) {
  const t = useTranslations("notes");
  const title = !editing
    ? ""
    : editing.kind === "note"
      ? t(editing.note ? "editTitle" : "addTitle")
      : t(editing.card ? "editCard" : "addCard");
  return (
    <Sheet open={editing !== null} onOpenChange={(open) => (open ? null : onClose())}>
      <SheetContent side="bottom" aria-describedby={undefined} className="mx-auto max-h-[92dvh] max-w-2xl gap-0 overflow-y-auto rounded-t-xl pb-[env(safe-area-inset-bottom)]">
        <SheetHeader className="pt-5 pb-2">
          <SheetTitle>{title}</SheetTitle>
        </SheetHeader>
        <div className="px-4 pb-5">
          {editing?.kind === "note" ? <NoteForm key={editing.note?.id ?? "new"} note={editing.note} onDone={onClose} {...place} /> : null}
          {editing?.kind === "card" ? <CardForm key={editing.card?.id ?? "new"} card={editing.card} onDone={onClose} {...place} /> : null}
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
        toast.error(errors("unknown"));
        return;
      }
      toast(message);
      onDone();
    });
  return { pending, run };
}

const TYPES = ["summary", "mistake", "takeaway", "open_question"] as const;

function NoteForm({ note, subjectId, topic, onDone }: Place & { note: NoteView | null; onDone: () => void }) {
  const t = useTranslations("notes");
  const common = useTranslations("common");
  const id = useId();
  const [type, setType] = useState<NoteView["type"]>(note?.type ?? "takeaway");
  const [content, setContent] = useState(note?.content ?? "");
  const [example, setExample] = useState(note?.example ?? "");
  const { pending, run } = useSave(onDone);
  const canResolve = note && (note.type === "mistake" || note.type === "open_question");

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        run(() => saveNote({ id: note?.id ?? null, subjectId, topic, type, content, example }), t("saved"));
      }}
    >
      {note ? null : (
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}-type`}>{t("type")}</Label>
          <Select value={type} onValueChange={(value) => setType(value as NoteView["type"])}>
            <SelectTrigger id={`${id}-type`} className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent position="popper">
              {TYPES.map((value) => (
                <SelectItem key={value} value={value}>
                  {t(value)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-text`}>{note ? t(note.type) : t("text")}</Label>
        <Textarea id={`${id}-text`} value={content} maxLength={4000} rows={4} required onChange={(event) => setContent(event.target.value)} />
      </div>
      {type === "mistake" ? (
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}-example`}>{t("example")}</Label>
          <Textarea id={`${id}-example`} value={example} maxLength={2000} rows={2} onChange={(event) => setExample(event.target.value)} />
        </div>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={pending || !content.trim()}>
          {common("save")}
        </Button>
        {canResolve ? (
          <Button type="button" variant="outline" disabled={pending} onClick={() => run(() => setNoteResolved(note.id, !note.resolved), t("saved"))}>
            {t(note.resolved ? "markOpen" : "markResolved")}
          </Button>
        ) : null}
        {note ? (
          <Button type="button" variant="destructive" className="ml-auto" disabled={pending} onClick={() => run(() => deleteNote(note.id), t("deleted"))}>
            {common("delete")}
          </Button>
        ) : null}
      </div>
    </form>
  );
}

function CardForm({ card, subjectId, topic, onDone }: Place & { card: CardView | null; onDone: () => void }) {
  const t = useTranslations("notes");
  const common = useTranslations("common");
  const id = useId();
  const [question, setQuestion] = useState(card?.question ?? "");
  const [answer, setAnswer] = useState(card?.answer ?? "");
  const { pending, run } = useSave(onDone);
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        run(() => saveCard({ id: card?.id ?? null, subjectId, topic, question, answer }), t("saved"));
      }}
    >
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-question`}>{t("question")}</Label>
        <Textarea id={`${id}-question`} value={question} maxLength={1000} rows={2} required onChange={(event) => setQuestion(event.target.value)} />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-answer`}>{t("answer")}</Label>
        <Textarea id={`${id}-answer`} value={answer} maxLength={2000} rows={3} required onChange={(event) => setAnswer(event.target.value)} />
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={pending || !question.trim() || !answer.trim()}>
          {common("save")}
        </Button>
        {card ? (
          <Button type="button" variant="destructive" className="ml-auto" disabled={pending} onClick={() => run(() => deleteCard(card.id), t("deleted"))}>
            {common("delete")}
          </Button>
        ) : null}
      </div>
    </form>
  );
}
