"use client";

import { ChevronRight, Phone } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState, useTransition } from "react";

import { type MaterialOption, MaterialSheet } from "@/components/chat/material-sheet";
import { ModeSheet } from "@/components/modes/mode-picker";
import { Button } from "@/components/ui/button";
import { coverClass, type Subject } from "@/lib/subjects";
import type { LearningMode } from "@/lib/tutor/modes";
import { cn } from "@/lib/utils";
import { post } from "@/lib/voice/client/api";
import type { CallState, VoiceConnection, VoiceProviderId } from "@/lib/voice/types";

import { type MicrophoneAnswer, requestMicrophone } from "./microphone";
import { handOverCall } from "./pending-call";

interface PreCallProps {
  initialMode: LearningMode;
  initialLanguage: "de" | "en";
  initialSubjectId: string | null;
  initialDocumentIds: string[];
  topic: string | null;
  subjects: Subject[];
  documents: MaterialOption[];
  balance: number;
  provider: VoiceProviderId;
}

type Problem = { kind: "microphone"; reason: Exclude<MicrophoneAnswer, "ready"> } | { kind: "server"; text: string };

/** What the call will be about, written on the label of an exercise book. */
export function PreCall({
  initialMode,
  initialLanguage,
  initialSubjectId,
  initialDocumentIds,
  topic,
  subjects,
  documents,
  balance,
  provider,
}: PreCallProps) {
  const t = useTranslations("call");
  const modes = useTranslations("modes");
  const common = useTranslations("common");
  const credits = useTranslations("credits");
  const errors = useTranslations("errors");
  const router = useRouter();
  const [mode, setMode] = useState(initialMode);
  const [language, setLanguage] = useState(initialLanguage);
  const [subjectId, setSubjectId] = useState(initialSubjectId);
  const [documentIds, setDocumentIds] = useState(initialDocumentIds);
  const [sheet, setSheet] = useState<"mode" | "material" | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [starting, startTransition] = useTransition();
  const requestId = useRef<string | null>(null);

  const subject = subjects.find((item) => item.id === subjectId);
  const chosen = documents.filter((document) => documentIds.includes(document.id));
  const material =
    chosen.length === 1
      ? chosen[0].name
      : chosen.length > 1
        ? t("documents", { count: chosen.length })
        : subject && documents.some((document) => document.subjectId === subject.id)
          ? t("allMaterial")
          : t("noMaterial");

  // Load the voice code while the student is still reading.
  useEffect(() => {
    if (provider === "gemini-live") void import("./transports/gemini-live");
    if (provider === "elevenlabs") void import("./transports/elevenlabs");
  }, [provider]);

  function start() {
    setProblem(null);
    startTransition(async () => {
      // First the microphone, then the credit.
      const microphone = await requestMicrophone();
      if (microphone !== "ready") {
        setProblem({ kind: "microphone", reason: microphone });
        return;
      }
      // The same id until there is an answer: a repeated request never costs a second credit.
      requestId.current ??= crypto.randomUUID();
      const answer = await post<{ state: CallState; connection: VoiceConnection }>("/api/voice/session", {
        requestId: requestId.current,
        mode,
        language,
        subjectId,
        topic,
        documentIds,
      });
      if (answer.ok) {
        handOverCall({ state: answer.state, connection: answer.connection });
        router.push(`/call/${answer.state.id}`);
        return;
      }
      if (answer.error !== "network") requestId.current = null;
      if (answer.error === "openCall" || answer.error === "noCredits") router.refresh();
      setProblem({
        kind: "server",
        text:
          answer.error === "openCall" || answer.error === "voiceUnavailable" || answer.error === "tooFast"
            ? t(`error_${answer.error}`)
            : answer.error === "noCredits"
              ? t("noCredits")
              : answer.error === "network" || answer.error === "unauthorized"
                ? errors(answer.error)
                : errors("unknown"),
      });
    });
  }

  const chatLink = `/chat?${new URLSearchParams({
    mode,
    ...(subjectId ? { subject: subjectId } : {}),
    ...(documentIds.length === 1 ? { document: documentIds[0] } : {}),
    ...(topic ? { topic } : {}),
  })}`;

  return (
    <div className="mt-6 max-w-md">
      <section
        aria-label={t("label")}
        className={cn("relative overflow-hidden rounded-l-md rounded-r-2xl py-7 pr-5 pl-10", subject ? coverClass(subject.color) : "bg-primary")}
      >
        <span aria-hidden className="absolute inset-y-0 left-0 w-5 border-r border-black/10 bg-black/20" />
        <div className="rounded-sm bg-background p-1.5">
          <div className="border-[1.5px] border-primary px-3.5 pt-1 pb-3">
            <LabelRow field={t("subject")} value={subject?.name ?? t("noSubject")} onClick={() => setSheet("material")} />
            {topic ? (
              <div className="grid grid-cols-[4.5rem_minmax(0,1fr)] items-baseline border-b border-primary/30 py-2">
                <span className="text-sm text-muted-foreground">{common("topic")}</span>
                <span className="line-clamp-2 font-hand text-[1.05rem] leading-8 text-primary wrap-anywhere">{topic}</span>
              </div>
            ) : null}
            <LabelRow field={t("material")} value={material} onClick={() => setSheet("material")} />
            <LabelRow field={t("mode")} value={modes(mode)} onClick={() => setSheet("mode")} />
            <fieldset className="grid grid-cols-[4.5rem_minmax(0,1fr)] items-baseline border-b border-primary/30 py-1">
              <legend className="float-left text-sm text-muted-foreground">{t("language")}</legend>
              <div className="flex">
                {(["de", "en"] as const).map((code) => (
                  <label
                    key={code}
                    className="cursor-pointer rounded-sm py-1.5 pr-5 has-focus-visible:outline-3 has-focus-visible:outline-ring"
                  >
                    <input
                      type="radio"
                      name="language"
                      value={code}
                      checked={language === code}
                      onChange={() => setLanguage(code)}
                      className="sr-only"
                    />
                    <span className={cn("font-hand text-[1.05rem] leading-8", language === code ? "marked -mx-1 px-1 text-primary" : "text-muted-foreground")}>
                      {code === "de" ? "Deutsch" : "English"}
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
          </div>
        </div>
      </section>

      {balance < 1 ? (
        <div className="mt-6">
          <p className="leading-relaxed">{t("noCredits")}</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button asChild size="lg">
              <Link href="/credits">{t("getCredits")}</Link>
            </Button>
            <Button asChild size="lg" variant="outline">
              <Link href={chatLink}>{t("chatInstead")}</Link>
            </Button>
          </div>
        </div>
      ) : (
        <>
          {problem ? (
            <div role="alert" className="mt-5 rounded-lg bg-redpen-soft px-4 py-3.5">
              {problem.kind === "microphone" ? <p className="font-heading text-lg font-semibold">{t("micTitle")}</p> : null}
              <p className="leading-relaxed">{problem.kind === "microphone" ? t(`mic_${problem.reason}`) : problem.text}</p>
              <Link href={chatLink} className="mt-1 inline-flex min-h-11 items-center font-medium text-primary underline underline-offset-4">
                {t("chatInstead")}
              </Link>
            </div>
          ) : null}
          <Button size="lg" className="mt-5 w-full" disabled={starting} onClick={start}>
            <Phone aria-hidden className="size-5" />
            {starting ? t("starting") : t("start")}
          </Button>
          <p className="mt-2.5 text-center">{t("cost", { count: credits("balance", { count: balance }) })}</p>
        </>
      )}

      <p className="mt-5 border-t pt-4 text-sm leading-relaxed text-muted-foreground">
        {provider === "mock" ? `${t("demo")} ` : null}
        {t("transcribed")}{" "}
        <Link href="/datenschutz" className="text-foreground underline underline-offset-4">
          {t("privacy")}
        </Link>
      </p>

      <ModeSheet open={sheet === "mode"} onOpenChange={(open) => setSheet(open ? "mode" : null)} value={mode} onChange={setMode} />
      <MaterialSheet
        open={sheet === "material"}
        onOpenChange={(open) => setSheet(open ? "material" : null)}
        subjects={subjects}
        documents={documents}
        subjectId={subjectId}
        documentIds={documentIds}
        onSubject={setSubjectId}
        onDocuments={setDocumentIds}
      />
    </div>
  );
}

function LabelRow({ field, value, onClick }: { field: string; value: string; onClick: () => void }) {
  const t = useTranslations("call");
  return (
    <button
      type="button"
      onClick={onClick}
      aria-haspopup="dialog"
      className="grid w-full grid-cols-[4.5rem_minmax(0,1fr)_auto] items-baseline border-b border-primary/30 py-2 text-left hover:bg-muted"
    >
      <span className="text-sm text-muted-foreground">{field}</span>
      <span className="line-clamp-2 font-hand text-[1.05rem] leading-8 text-primary wrap-anywhere">{value}</span>
      <span className="sr-only">{t("change")}</span>
      <ChevronRight aria-hidden className="size-4 self-center text-muted-foreground" />
    </button>
  );
}
