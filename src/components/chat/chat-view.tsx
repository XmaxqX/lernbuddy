"use client";

import { ArrowLeft, BookOpen, EllipsisVertical } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Fragment, useCallback, useEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";

import { deleteThread, updateThread } from "@/app/actions/chat";
import { ModePicker } from "@/components/modes/mode-picker";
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
import { Turnstile, type TurnstileHandle } from "@/components/turnstile";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import type { Thread } from "@/lib/chat/store";
import type { ChatAttachment, ChatMessage, QuizScore } from "@/lib/chat/types";
import type { Subject } from "@/lib/subjects";
import { GRADED_MODES, type LearningMode } from "@/lib/tutor/modes";

import { AnswerClock } from "./answer-clock";
import { Composer } from "./composer";
import { Markdown } from "./markdown";
import { type MaterialOption, MaterialSheet } from "./material-sheet";
import { MessageView } from "./message";
import { takeOver } from "./pending";
import { UploadStatus } from "./upload-status";
import { useChat } from "./use-chat";
import { useMaterial } from "./use-material";

interface ChatViewProps {
  thread: Thread;
  initialMessages: ChatMessage[];
  initialScore: QuizScore;
  subjects: Subject[];
  documents: MaterialOption[];
  /** Server time of the page, to tell a fresh question from an old one. */
  now: number;
  /** A new account: Cloudflare has a look before the first message. */
  checkHuman: boolean;
}

export function ChatView({ thread, initialMessages, initialScore, subjects, documents: initialDocuments, now, checkHuman }: ChatViewProps) {
  const t = useTranslations("chat");
  const modes = useTranslations("modes");
  const common = useTranslations("common");
  const errors = useTranslations("errors");
  const legal = useTranslations("legal");
  const router = useRouter();
  const [mode, setMode] = useState<LearningMode>(thread.mode);
  const [subjectId, setSubjectId] = useState(thread.subjectId);
  const [documentIds, setDocumentIds] = useState(thread.documentIds);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, startDeleting] = useTransition();
  const [finishing, startFinishing] = useTransition();
  const human = useRef<TurnstileHandle>(null);
  const takeHumanToken = useCallback(async () => (await human.current?.take()) ?? null, []);
  const { messages, draft, status, score, send, retry, stop } = useChat({ threadId: thread.id, initialMessages, initialScore, now, takeHumanToken });

  const chooseDocuments = useCallback(
    (ids: string[]) => {
      setDocumentIds(ids);
      void updateThread(thread.id, { documentIds: ids });
    },
    [thread.id],
  );
  const onAttached = useCallback(
    (id: string) =>
      setDocumentIds((ids) => {
        const next = ids.includes(id) ? ids : [...ids, id];
        void updateThread(thread.id, { documentIds: next });
        return next;
      }),
    [thread.id],
  );
  const material = useMaterial(initialDocuments, subjectId, onAttached);

  // The clock runs from the moment a question is complete until it is answered.
  const lastMessage = messages.at(-1);
  const examSince = mode === "exam_drill" && status === "idle" && lastMessage?.role === "tutor" ? Date.parse(lastMessage.createdAt) : null;

  // Leaving after some work means the session is over: time for the notes.
  const unnoted = useRef(false);
  useEffect(() => {
    const leave = () => {
      if (!unnoted.current) return;
      unnoted.current = false;
      navigator.sendBeacon(`/api/chat/${thread.id}/close`);
    };
    window.addEventListener("pagehide", leave);
    return () => {
      window.removeEventListener("pagehide", leave);
      leave();
    };
  }, [thread.id]);

  function finish() {
    startFinishing(async () => {
      const response = await fetch(`/api/chat/${thread.id}/close`, { method: "POST" }).catch(() => null);
      if (!response?.ok) {
        toast.error(errors("network"));
        return;
      }
      unnoted.current = false;
      const { summaryId } = (await response.json()) as { summaryId: string | null };
      router.push(summaryId ? `/sessions/${summaryId}` : "/home");
    });
  }

  const submit = useCallback(
    (text: string, attachments: ChatAttachment[]) => {
      unnoted.current = true;
      const seconds = examSince === null ? null : Math.min(36_000, Math.max(0, Math.round((Date.now() - examSince) / 1000)));
      send(text, attachments, mode, seconds);
    },
    [examSince, mode, send],
  );

  // A question typed on the start page goes out as soon as this page is open.
  // Deferred, so that a mount React throws away again doesn't send it.
  useEffect(() => {
    const timer = setTimeout(() => {
      const question = takeOver(thread.id);
      if (!question) return;
      unnoted.current = true;
      send(question.text, question.attachments, thread.mode, null);
    });
    return () => clearTimeout(timer);
  }, [send, thread.id, thread.mode]);

  useStickToBottom([messages.length, draft, status]);

  const busy = status === "waiting" || status === "streaming";
  const title = messages.find((message) => message.role === "student")?.content.slice(0, 80) || thread.title || t("title");
  const graded = GRADED_MODES.includes(mode);

  return (
    <div className="flex flex-1 flex-col">
      <header className="sticky top-0 z-20 border-b bg-background">
        <div className="mx-auto flex min-h-14 w-full max-w-3xl flex-wrap items-center gap-x-1 px-1.5 md:px-4">
          <Button asChild variant="ghost" size="icon">
            <Link href="/chat" aria-label={common("back")}>
              <ArrowLeft aria-hidden />
            </Link>
          </Button>
          <h1 className="sr-only">{title}</h1>
          <div className="min-w-0 flex-1 md:flex-none">
            <ModePicker
              className="max-w-full"
              value={mode}
              onChange={(next) => {
                setMode(next);
                void updateThread(thread.id, { mode: next });
              }}
            />
          </div>
          {graded && score.total > 0 ? (
            // Next to the mode on large screens, in a line of its own on phones.
            <p role="status" className="order-last basis-full px-2.5 pb-2 text-sm text-muted-foreground tabular-nums md:order-none md:ml-1 md:basis-auto md:p-0">
              {t("score", { correct: String(score.correct), total: String(score.total) })}
            </p>
          ) : null}
          <div className="ml-auto flex">
            <Button
              variant="ghost"
              size="icon"
              aria-label={documentIds.length > 0 ? `${t("settings")}, ${documentIds.length}` : t("settings")}
              className="relative"
              onClick={() => setSettingsOpen(true)}
            >
              <BookOpen aria-hidden />
              {documentIds.length > 0 ? (
                <span aria-hidden className="absolute top-1 right-0.5 grid h-4.5 min-w-4.5 place-items-center rounded-full bg-marker px-1 text-xs font-semibold tabular-nums">
                  {documentIds.length}
                </span>
              ) : null}
            </Button>
            {messages.filter((message) => message.role === "student").length >= 2 ? (
              <Button variant="secondary" size="sm" className="self-center" disabled={finishing} onClick={finish}>
                {t("finish")}
              </Button>
            ) : null}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" aria-label={common("more")}>
                  <EllipsisVertical aria-hidden />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52">
                <DropdownMenuItem variant="destructive" onSelect={() => setDeleteOpen(true)}>
                  {t("delete")}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </header>

      <div role="log" aria-busy={busy} className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 pt-6 pb-6">
        {messages.map((message, index) => {
          const before = messages[index - 1];
          return (
            <Fragment key={message.id}>
              {before && before.mode !== message.mode ? (
                <p className="flex items-center gap-3 text-sm text-muted-foreground before:h-px before:flex-1 before:bg-border after:h-px after:flex-1 after:bg-border">
                  {t("modeNow", { mode: modes(message.mode) })}
                </p>
              ) : null}
              <MessageView message={message} />
            </Fragment>
          );
        })}
        {draft ? <Markdown text={draft} /> : null}
        {status === "waiting" && !draft ? <Thinking label={t("thinking")} /> : null}
        {status !== "idle" && status !== "waiting" && status !== "streaming" ? (
          <div role="alert" className="flex flex-col items-start gap-3 rounded-lg bg-redpen-soft px-4 py-3">
            <p className="text-redpen">{t(status)}</p>
            {status !== "limit" ? (
              <Button variant="outline" size="sm" onClick={() => retry(mode)}>
                {t("askAgain")}
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>

      <div className="sticky bottom-0 border-t bg-background pb-[env(safe-area-inset-bottom)]">
        <div className="mx-auto w-full max-w-3xl px-3 py-2.5 md:px-4">
          {checkHuman ? <Turnstile ref={human} action="first-message" /> : null}
          <Composer
            onSend={submit}
            onDocuments={material.attach}
            busy={busy}
            onStop={stop}
            placeholder={examSince !== null ? t("placeholderAnswer") : t("placeholder")}
            autoFocus={messages.length === 0}
            status={
              <>
                {examSince !== null ? <AnswerClock since={examSince} /> : null}
                <UploadStatus uploads={material.uploads} reading={material.reading} onDismiss={material.dismiss} />
              </>
            }
          />
          <p className="mt-1.5 text-center text-xs text-muted-foreground">{legal("aiNote")}</p>
        </div>
      </div>

      <MaterialSheet
        open={settingsOpen}
        onOpenChange={setSettingsOpen}
        subjects={subjects}
        documents={material.documents}
        subjectId={subjectId}
        documentIds={documentIds}
        onSubject={(id) => {
          setSubjectId(id);
          void updateThread(thread.id, { subjectId: id });
        }}
        onDocuments={chooseDocuments}
      />

      <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("deleteTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{t("deleteBody")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>{common("cancel")}</AlertDialogCancel>
            <Button
              variant="destructive"
              disabled={deleting}
              onClick={() =>
                startDeleting(async () => {
                  const result = await deleteThread(thread.id).catch(() => ({ ok: false }));
                  if (result.ok) router.replace("/chat");
                  else toast.error(errors("unknown"));
                })
              }
            >
              {common("delete")}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function Thinking({ label }: { label: string }) {
  return (
    <p role="status" className="flex items-center gap-2.5 text-muted-foreground">
      <span aria-hidden className="flex gap-1">
        {[0, 160, 320].map((delay) => (
          <span key={delay} className="size-1.5 animate-pulse rounded-full bg-redpen" style={{ animationDelay: `${delay}ms` }} />
        ))}
      </span>
      {label}
    </p>
  );
}

/** Follows the conversation, unless the student scrolled up to read something again. */
function useStickToBottom(dependencies: unknown[]) {
  const pinned = useRef(true);
  useEffect(() => {
    const onScroll = () => {
      const { scrollHeight, clientHeight } = document.documentElement;
      pinned.current = scrollHeight - clientHeight - window.scrollY < 120;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  useEffect(() => {
    if (pinned.current) window.scrollTo({ top: document.documentElement.scrollHeight });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, dependencies);
}
