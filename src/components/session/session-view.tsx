import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { TurnList } from "@/components/call/transcript";
import { Markdown } from "@/components/chat/markdown";
import { MarginMark } from "@/components/notes/marks";
import { MasteryBar } from "@/components/notes/mastery";
import { MarginList, MarginRow, Section } from "@/components/shell/page";
import { SubjectTag } from "@/components/subjects/subject-tag";
import { Button } from "@/components/ui/button";
import type { SessionNote, SessionSummary } from "@/lib/data/sessions";
import type { Subject } from "@/lib/subjects";
import type { CallTurn } from "@/lib/voice/types";

import { PendingNotes, RetryNotes } from "./pending";

export interface CallFacts {
  seconds: number;
  refunded: boolean;
  expired: boolean;
  turns: CallTurn[];
}

interface SessionViewProps {
  summary: SessionSummary;
  notes: SessionNote[];
  cards: number;
  subjects: Subject[];
  call: CallFacts | null;
  /** The chat still exists. */
  chatLink: string | null;
  /** The coach's one question, if there is one to ask. */
  question: ReactNode;
}

/** What a chat or call was about, right after it and any time later. */
export function SessionView({ summary, notes, cards, subjects, call, chatLink, question }: SessionViewProps) {
  const t = useTranslations("session");
  const format = useFormatter();
  const facts = (
    <p className="text-muted-foreground">
      {[
        t(summary.kind === "voice" ? "callTitle" : "chatTitle"),
        format.dateTime(new Date(summary.createdAt), { weekday: "long", day: "numeric", month: "long" }),
        call ? t("minutes", { minutes: Math.round(call.seconds / 60) }) : null,
      ]
        .filter(Boolean)
        .join(", ")}
    </p>
  );
  const notices =
    call?.refunded || call?.expired ? (
      <p className="mt-2">
        {call.expired ? `${t("expired")} ` : null}
        {call.refunded ? <span className="font-medium text-correct">{t("refunded")}</span> : null}
      </p>
    ) : null;
  const more = (
    <>
      {chatLink ? (
        <Button asChild variant="outline">
          <Link href={chatLink}>{t("continueChat")}</Link>
        </Button>
      ) : null}
      <Button asChild variant="outline">
        <Link href="/home">{t("toHome")}</Link>
      </Button>
    </>
  );

  if (summary.status === "pending") {
    return (
      <>
        <PendingNotes />
        <div className="mt-6 flex flex-wrap gap-2">{more}</div>
      </>
    );
  }

  if (summary.status === "empty" || summary.status === "failed") {
    const failed = summary.status === "failed";
    return (
      <>
        {facts}
        <h1 className="mt-1 text-3xl leading-tight font-bold tracking-tight">{t(failed ? "failedTitle" : "emptyTitle")}</h1>
        <p className="mt-2 max-w-md leading-relaxed">{t(failed ? "failedBody" : "emptyBody")}</p>
        {notices}
        <div className="mt-6 flex flex-wrap gap-2">
          {failed ? <RetryNotes summaryId={summary.id} /> : null}
          {more}
        </div>
        <TranscriptSection call={call} />
      </>
    );
  }

  const groups = [
    { type: "mistake" as const, title: t("mistakes") },
    { type: "takeaway" as const, title: t("takeaways") },
    { type: "open_question" as const, title: t("openQuestions") },
  ];
  return (
    <>
      {facts}
      <h1 className="mt-1 text-3xl leading-tight font-bold tracking-tight md:text-4xl">
        {summary.title ?? t(summary.kind === "voice" ? "callTitle" : "chatTitle")}
      </h1>
      {summary.summary ? <Markdown text={summary.summary} className="mt-3 max-w-xl text-lg" /> : null}
      {notices}

      {summary.progress.length > 0 ? (
        <Section title={t("progress")}>
          <ul className="flex flex-col gap-4">
            {summary.progress.map((item) => {
              const subject = subjects.find((candidate) => candidate.id === item.subject_id);
              return (
                <li key={`${item.subject_id}${item.topic}`}>
                  <div className="flex items-baseline justify-between gap-4">
                    <span className="flex min-w-0 flex-wrap gap-x-3">
                      <span className="font-medium">{item.topic}</span>
                      {subject ? <SubjectTag subject={subject} className="text-muted-foreground" /> : null}
                    </span>
                    <span className="shrink-0 tabular-nums">
                      <span className="text-sm text-muted-foreground">
                        {item.previous_score === null ? t("progressNew") : t("progressChange", { before: String(item.previous_score) })}
                      </span>{" "}
                      <span className="font-heading text-xl font-semibold">{item.score}</span>
                    </span>
                  </div>
                  <MasteryBar score={item.score} before={item.previous_score} className="mt-1.5" />
                </li>
              );
            })}
          </ul>
        </Section>
      ) : null}

      {groups.map(({ type, title }) => {
        const items = notes.filter((note) => note.type === type);
        if (items.length === 0) return null;
        return (
          <Section key={type} title={title}>
            <MarginList>
              {items.map((note) => (
                <MarginRow key={note.id} margin={<MarginMark type={type} />}>
                  <Markdown text={note.content} />
                  {note.example ? <Markdown text={note.example} className="mt-1 text-muted-foreground" /> : null}
                </MarginRow>
              ))}
            </MarginList>
          </Section>
        );
      })}

      {cards > 0 ? (
        <Section title={t("cards", { count: cards })}>
          <Button asChild>
            <Link href={`/notes/cards?session=${summary.id}`}>{t("practise")}</Link>
          </Button>
        </Section>
      ) : null}

      {summary.nextStep ? (
        <Section title={t("nextStep")}>
          <Markdown text={summary.nextStep} className="max-w-xl" />
        </Section>
      ) : null}

      {question}

      <div className="mt-8 flex flex-wrap gap-2">
        {more}
        <Button asChild variant="outline">
          <Link href="/notes">{t("toNotes")}</Link>
        </Button>
      </div>
      <TranscriptSection call={call} />
    </>
  );
}

function TranscriptSection({ call }: { call: CallFacts | null }) {
  const t = useTranslations("session");
  if (!call || call.turns.length === 0) return null;
  return (
    <details className="group mt-9">
      <summary className="inline-flex min-h-11 cursor-pointer items-center font-medium text-primary underline underline-offset-4">
        {t("showTranscript")}
      </summary>
      <div className="sheet -mx-4 mt-2 border-y md:mx-0">
        <TurnList turns={call.turns} />
      </div>
    </details>
  );
}
