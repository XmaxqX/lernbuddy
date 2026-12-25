"use client";

import { EllipsisVertical, Pencil } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { deleteTopic } from "@/app/actions/notes";
import { Markdown } from "@/components/chat/markdown";
import { MarginList, MarginRow } from "@/components/shell/page";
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
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import type { NoteView, TopicView } from "@/lib/data/notes";
import { cn } from "@/lib/utils";

import { MarginMark } from "./marks";
import { MasteryBar } from "./mastery";
import { type Editing, NoteSheet } from "./note-sheet";

/** One topic on one page: mastery, notes with the tutor's marks in the margin, flashcards. */
export function TopicSection({ subjectId, topic }: { subjectId: string | null; topic: TopicView }) {
  const t = useTranslations("notes");
  const common = useTranslations("common");
  const errors = useTranslations("errors");
  const [editing, setEditing] = useState<Editing | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [showResolved, setShowResolved] = useState(false);
  const [pending, startTransition] = useTransition();
  const { mastery } = topic;
  const resolved = topic.notes.filter((note) => note.resolved);
  const visible = showResolved ? topic.notes : topic.notes.filter((note) => !note.resolved);

  return (
    <section className="mt-9" aria-label={topic.topic}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1 pt-1.5">
          <h2 className="text-xl leading-snug font-semibold wrap-anywhere">{topic.topic}</h2>
          {mastery ? (
            <div className="mt-1.5 flex items-center gap-3">
              <MasteryBar score={mastery.score} className="flex-1" />
              <p className="shrink-0 text-sm text-muted-foreground">
                <span className="font-heading text-lg font-semibold text-foreground tabular-nums">{mastery.score}</span> {t(`trend_${mastery.trend}`)}
              </p>
            </div>
          ) : null}
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" aria-label={`${common("more")}: ${topic.topic}`}>
              <EllipsisVertical aria-hidden />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-60">
            <DropdownMenuItem onSelect={() => setEditing({ kind: "note", note: null })}>{t("add")}</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => setEditing({ kind: "card", card: null })}>{t("addCard")}</DropdownMenuItem>
            {resolved.length > 0 ? (
              <DropdownMenuItem onSelect={() => setShowResolved(!showResolved)}>{t(showResolved ? "hideResolved" : "showResolved")}</DropdownMenuItem>
            ) : null}
            <DropdownMenuItem variant="destructive" onSelect={() => setDeleting(true)}>
              {t("deleteTopic")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {visible.length > 0 ? (
        <MarginList className="mt-3">
          {visible.map((note) => (
            <NoteRow key={note.id} note={note} onEdit={() => setEditing({ kind: "note", note })} />
          ))}
        </MarginList>
      ) : null}

      {topic.cards.length > 0 ? (
        <details className="mt-2">
          <summary className="inline-flex min-h-11 cursor-pointer items-center font-medium text-primary underline underline-offset-4">
            {t("cardList", { count: topic.cards.length })}
          </summary>
          <ul className="border-y">
            {topic.cards.map((card) => (
              <li key={card.id} className="flex items-start gap-2 border-b py-2.5 last:border-b-0">
                <div className="min-w-0 flex-1 pt-1.5">
                  <Markdown text={card.question} className="font-medium" />
                  <Markdown text={card.answer} className="mt-0.5 text-muted-foreground" />
                </div>
                <EditButton label={`${t("editCard")}: ${card.question}`} onClick={() => setEditing({ kind: "card", card })} />
              </li>
            ))}
          </ul>
        </details>
      ) : null}

      <NoteSheet editing={editing} onClose={() => setEditing(null)} subjectId={subjectId} topic={topic.topic} />
      <AlertDialog open={deleting} onOpenChange={setDeleting}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("deleteTopicTitle", { topic: topic.topic })}</AlertDialogTitle>
            <AlertDialogDescription>{t("deleteTopicBody")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>{common("cancel")}</AlertDialogCancel>
            <Button
              variant="destructive"
              disabled={pending}
              onClick={() =>
                startTransition(async () => {
                  const result = await deleteTopic({ subjectId, topic: topic.topic }).catch(() => ({ ok: false }));
                  if (!result.ok) toast.error(errors("unknown"));
                  setDeleting(false);
                })
              }
            >
              {common("delete")}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}

function NoteRow({ note, onEdit }: { note: NoteView; onEdit: () => void }) {
  const t = useTranslations("notes");
  const facts = [
    note.occurrences > 1 ? t("times", { count: note.occurrences }) : null,
    note.edited ? t("edited") : null,
    note.resolved ? t("resolved") : null,
  ].filter(Boolean);
  return (
    <MarginRow margin={<MarginMark type={note.type} faded={note.resolved} />}>
      <div className="flex items-start gap-1">
        <div className={cn("min-w-0 flex-1", note.resolved && "text-muted-foreground line-through decoration-1")}>
          {note.type === "summary" ? null : <span className="sr-only">{t(note.type)}: </span>}
          <Markdown text={note.content} />
          {note.example ? <Markdown text={note.example} className="mt-1 text-muted-foreground" /> : null}
          {facts.length > 0 ? <p className="mt-1 text-sm text-muted-foreground">{facts.join(", ")}</p> : null}
        </div>
        <EditButton label={`${t("edit")}: ${note.content.slice(0, 60)}`} onClick={onEdit} />
      </div>
    </MarginRow>
  );
}

function EditButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <Button variant="ghost" size="icon" aria-label={label} className="-my-1.5 -mr-2 text-muted-foreground" onClick={onClick}>
      <Pencil aria-hidden />
    </Button>
  );
}
