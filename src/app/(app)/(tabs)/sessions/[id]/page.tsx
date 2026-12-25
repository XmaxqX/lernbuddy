import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { cache } from "react";
import { z } from "zod";

import { CoachQuestion } from "@/components/coach/coach-question";
import { type CallFacts, SessionView } from "@/components/session/session-view";
import { requireUser } from "@/lib/auth";
import { getThread } from "@/lib/chat/store";
import { loadCoachData } from "@/lib/coach/data";
import { coachQuestion } from "@/lib/coach/questions";
import { getProfile } from "@/lib/data/profile";
import { getSession } from "@/lib/data/sessions";
import { listSubjects } from "@/lib/data/subjects";
import { getCall, getTranscript, type VoiceSessionRow } from "@/lib/voice/session";

const load = cache(async (rawId: string) => {
  const id = z.uuid().safeParse(rawId);
  return id.success ? getSession(id.data) : null;
});

export async function generateMetadata({ params }: PageProps<"/sessions/[id]">): Promise<Metadata> {
  const [t, session] = await Promise.all([getTranslations("session"), load((await params).id)]);
  return { title: session?.summary.title ?? t(session?.summary.kind === "voice" ? "callTitle" : "chatTitle") };
}

export default async function SessionPage({ params }: PageProps<"/sessions/[id]">) {
  const user = await requireUser();
  const session = await load((await params).id);
  if (!session) notFound();
  const { summary } = session;
  const [profile, subjects, coach, call, thread] = await Promise.all([
    getProfile(),
    listSubjects(),
    loadCoachData(),
    summary.kind === "voice" ? getCall(user.id, summary.sourceId) : null,
    summary.kind === "chat" ? getThread(summary.sourceId) : null,
  ]);
  const facts: CallFacts | null = call
    ? {
        seconds: Number(call.connected_seconds),
        refunded: call.credit_state === "refunded",
        expired: call.end_reason === "grace_expired",
        turns: await getTranscript(call.id),
      }
    : null;

  // Right after the session only, and not again if the tutor already asked on the phone.
  const asked = call ? tutorAsked(call) : false;
  const question = asked || !isRecent(summary.createdAt) ? null : coachQuestion({ ...coach, snooze: profile.coachSnooze, now: currentTime() }, "session");
  const weakest = [...summary.progress].sort((a, b) => a.score - b.score)[0];

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pt-6 pb-10 md:px-8 md:pt-10">
      <SessionView
        summary={summary}
        notes={session.notes}
        cards={session.cards}
        subjects={subjects}
        call={facts}
        chatLink={thread ? `/chat/${thread.id}` : null}
        question={
          question ? (
            <CoachQuestion question={question} subjects={subjects} topic={weakest?.topic} subjectId={weakest?.subject_id} />
          ) : null
        }
      />
    </div>
  );
}

/** At the end of a full call and before hanging up itself, the tutor asks what comes next. */
function tutorAsked(call: VoiceSessionRow): boolean {
  return call.end_reason === "time_limit" || call.end_reason === "tutor_ended";
}

function currentTime(): Date {
  return new Date();
}

function isRecent(createdAt: string): boolean {
  return Date.now() - Date.parse(createdAt) < 12 * 3_600_000;
}
