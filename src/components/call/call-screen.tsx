"use client";

import { Mic, MicOff, PhoneOff } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";

import { ModePicker } from "@/components/modes/mode-picker";
import { Button } from "@/components/ui/button";
import { formatClock } from "@/lib/format-clock";
import { cn } from "@/lib/utils";
import { createCallApi } from "@/lib/voice/client/api";
import { CallController, type CallSnapshot } from "@/lib/voice/client/controller";
import type { CallState, CallTurn } from "@/lib/voice/types";

import { ConfirmHangUp } from "./confirm-hang-up";
import { type MicrophoneAnswer, requestMicrophone } from "./microphone";
import { forgetCall, takeOverCall } from "./pending-call";
import { Transcript } from "./transcript";
import { VoiceLine } from "./voice-line";

const TRANSPORTS = {
  "gemini-live": dynamic(() => import("./transports/gemini-live"), { ssr: false }),
  elevenlabs: dynamic(() => import("./transports/elevenlabs"), { ssr: false }),
  mock: dynamic(() => import("./transports/mock"), { ssr: false }),
};

/** Under two minutes left, hanging up needs no second thought. */
const CONFIRM_ABOVE_SECONDS = 120;

interface CallScreenProps {
  state: CallState;
  turns: CallTurn[];
}

export function CallScreen({ state, turns }: CallScreenProps) {
  const t = useTranslations("call");
  const router = useRouter();
  const [controller] = useState(
    () =>
      new CallController({
        state,
        // Fresh from the page before. After a reload there is none, and the student taps to continue.
        connection: takeOverCall(state.id)?.connection ?? null,
        turns,
        api: createCallApi(state.id),
      }),
  );
  const call = useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
  const [muted, setMuted] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const { phase, connection } = call;

  useEffect(() => {
    controller.start();
    window.addEventListener("pagehide", controller.leave);
    window.addEventListener("online", controller.online);
    return () => {
      window.removeEventListener("pagehide", controller.leave);
      window.removeEventListener("online", controller.online);
      controller.leave();
    };
  }, [controller]);

  // The server decides what comes after the call.
  useEffect(() => {
    if (phase === "live") forgetCall();
    if (phase === "over" && !call.elsewhere) router.refresh();
  }, [phase, call.elsewhere, router]);

  const events = useMemo(() => (connection ? controller.eventsFor(connection) : null), [connection, controller]);
  const Transport = connection ? TRANSPORTS[connection.provider] : null;

  if (call.elsewhere || phase === "over") return <Gone elsewhere={call.elsewhere} />;

  const connected = phase === "live" || phase === "goodbye";
  const interrupted = phase === "interrupted" || phase === "reconnecting";
  const urgent = call.remainingSeconds <= 300;

  return (
    <main className="flex h-dvh flex-col">
      {Transport && connection && events ? (
        <Transport key={connection.conversationId} connection={connection} muted={muted} events={events} />
      ) : null}
      <h1 className="sr-only">{t("screenTitle")}</h1>

      <header className="border-b bg-background pt-[env(safe-area-inset-top)]">
        <div className="mx-auto flex h-14 w-full max-w-3xl items-center justify-between gap-3 px-2 md:px-6">
          <ModePicker value={call.mode} onChange={controller.setMode} disabled={!connected} />
          <p role="timer" aria-label={t("timeLeft")} className="shrink-0 px-2 font-heading text-2xl font-semibold tabular-nums">
            <span className={cn(urgent && "marked -mx-1.5 px-1.5 text-redpen")}>{formatClock(call.remainingSeconds)}</span>
          </p>
        </div>
      </header>

      <Notice call={call} />
      <Transcript turns={call.turns} />

      <footer className="border-t bg-background pb-[env(safe-area-inset-bottom)]">
        <div className="mx-auto w-full max-w-3xl px-4 pt-3 pb-4 md:px-6">
          {interrupted ? (
            <Interrupted call={call} onReconnect={() => void controller.reconnect()} onEnd={() => setConfirming(true)} />
          ) : (
            <>
              <VoiceLine levels={controller.levels} className="h-20 w-full" />
              <StateLabel call={call} muted={muted} />
              <div className="mt-3 grid grid-cols-2 gap-3">
                <Button size="lg" variant="outline" disabled={!connected} onClick={() => setMuted(!muted)}>
                  {muted ? <MicOff aria-hidden className="size-5 text-redpen" /> : <Mic aria-hidden className="size-5" />}
                  {muted ? t("unmute") : t("mute")}
                </Button>
                <Button
                  size="lg"
                  className="bg-redpen text-white hover:bg-[#a82420]"
                  disabled={phase === "ending"}
                  onClick={() => {
                    if (phase === "live" && call.remainingSeconds > CONFIRM_ABOVE_SECONDS) setConfirming(true);
                    else controller.hangUp();
                  }}
                >
                  <PhoneOff aria-hidden className="size-5" />
                  {t("hangUp")}
                </Button>
              </div>
            </>
          )}
        </div>
      </footer>

      <ConfirmHangUp
        open={confirming}
        onOpenChange={setConfirming}
        remainingSeconds={call.remainingSeconds}
        interrupted={interrupted}
        onConfirm={controller.hangUp}
      />
    </main>
  );
}

function StateLabel({ call, muted }: { call: CallSnapshot; muted: boolean }) {
  const t = useTranslations("call");
  const { phase, tutorSpeaking } = call;
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (phase !== "connecting") return;
    const timer = setTimeout(() => setSlow(true), 8000);
    return () => {
      clearTimeout(timer);
      setSlow(false);
    };
  }, [phase]);

  const label =
    phase === "connecting"
      ? t(slow ? "connectingSlow" : "connecting")
      : phase === "ending"
        ? t("ending")
        : phase === "goodbye"
          ? t("goodbye")
          : tutorSpeaking
            ? t("speaking")
            : muted
              ? t("muted")
              : t("listening");
  return (
    <p className={cn("mt-1 text-center font-medium", tutorSpeaking ? "text-redpen" : muted ? "text-foreground" : "text-primary")}>
      {label}
    </p>
  );
}

function Interrupted({ call, onReconnect, onEnd }: { call: CallSnapshot; onReconnect: () => void; onEnd: () => void }) {
  const t = useTranslations("call");
  const [microphone, setMicrophone] = useState<Exclude<MicrophoneAnswer, "ready"> | null>(null);
  const reconnecting = call.phase === "reconnecting";
  return (
    <div role="alert" className="py-1">
      <p className="font-heading text-xl font-semibold">{t("interruptedTitle")}</p>
      <p className="mt-1 leading-relaxed">
        {t("interruptedBody", { time: formatClock(call.remainingSeconds), resume: formatClock(call.resumeSeconds ?? 0) })}
      </p>
      {microphone ? <p className="mt-2 text-redpen">{t(`mic_${microphone}`)}</p> : null}
      {call.reconnectFailed && !reconnecting && !microphone ? <p className="mt-2 text-redpen">{t("reconnectFailed")}</p> : null}
      <div className="mt-4 grid gap-2 sm:grid-cols-2">
        <Button
          size="lg"
          disabled={reconnecting}
          onClick={async () => {
            const answer = await requestMicrophone();
            setMicrophone(answer === "ready" ? null : answer);
            if (answer === "ready") onReconnect();
          }}
        >
          {reconnecting ? t("reconnecting") : t("reconnect")}
        </Button>
        <Button size="lg" variant="outline" onClick={onEnd}>
          {t("endCall")}
        </Button>
      </div>
    </div>
  );
}

function Gone({ elsewhere }: { elsewhere: boolean }) {
  const t = useTranslations("call");
  return (
    <main className="paper-grid flex min-h-dvh flex-col justify-center px-6">
      <div className="mx-auto w-full max-w-md">
        <h1 className="text-2xl font-bold">{elsewhere ? t("elsewhereTitle") : t("doneTitle")}</h1>
        {elsewhere ? <p className="mt-2 leading-relaxed">{t("elsewhereBody")}</p> : null}
        <Button asChild size="lg" className="mt-6">
          <Link href="/home">{t("home")}</Link>
        </Button>
      </div>
    </main>
  );
}

/** Short news under the header: time warnings and saved plans. Screen readers hear it too. */
function Notice({ call: { phase, remainingSeconds, plansSaved } }: { call: CallSnapshot }) {
  const t = useTranslations("call");
  const time = phase !== "live" || remainingSeconds > 300 ? null : remainingSeconds > 120 ? "fiveMinutes" : "twoMinutes";
  return (
    <div role="status" className="bg-marker">
      {time ? <NoticeLine key={time} text={t(time)} /> : null}
      {plansSaved > 0 ? <NoticeLine key={plansSaved} text={t("planSaved")} /> : null}
    </div>
  );
}

function NoticeLine({ text }: { text: string }) {
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    const timer = setTimeout(() => setVisible(false), 7000);
    return () => clearTimeout(timer);
  }, []);
  return visible ? <p className="mx-auto max-w-3xl px-4 py-2 font-medium md:px-6">{text}</p> : null;
}
