import { FolderUp, Layers, MessageCircle, Phone } from "lucide-react";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { after } from "next/server";
import { getFormatter, getTranslations } from "next-intl/server";

import { OpenCall } from "@/components/call/open-call";
import { CoachQuestion } from "@/components/coach/coach-question";
import { shortDay } from "@/components/coach/day-name";
import { NextStepCard } from "@/components/coach/next-step-card";
import { MarginList, MarginRow, Section } from "@/components/shell/page";
import { SubjectTag } from "@/components/subjects/subject-tag";
import { Button } from "@/components/ui/button";
import { safeTimeZone, TIME_ZONE_COOKIE } from "@/i18n/config";
import { requireUser } from "@/lib/auth";
import { loadCoachData } from "@/lib/coach/data";
import { nextStep } from "@/lib/coach/next-step";
import { coachQuestion } from "@/lib/coach/questions";
import { countDueCards } from "@/lib/data/notes";
import { getProfile } from "@/lib/data/profile";
import { listSessions } from "@/lib/data/sessions";
import { listSubjects } from "@/lib/data/subjects";
import { noteForgottenSessions } from "@/lib/notes/sessions";
import { createClient } from "@/lib/supabase/server";
import { getOpenCall } from "@/lib/voice/session";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("home");
  return { title: t("title") };
}

export default async function HomePage() {
  const user = await requireUser();
  const [openCall] = await Promise.all([getOpenCall(user.id), noteForgottenSessions(user.id)]);
  const [t, format, profile, coach, subjects, sessions, dueCards] = await Promise.all([
    getTranslations("home"),
    getFormatter(),
    getProfile(),
    loadCoachData(),
    listSubjects(),
    listSessions(5),
    countDueCards(),
  ]);
  await followTimeZone(user.id, profile.timezone);

  const step = nextStep(coach);
  // One question per visit, and none while something more important is on the page.
  const question = openCall || !step ? null : coachQuestion({ ...coach, snooze: profile.coachSnooze, now: currentTime() }, "home");
  const upcoming = coach.items.filter((item) => item.status === "planned" && item.id !== step?.itemId).slice(0, 3);

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pt-7 pb-10 md:px-8 md:pt-10">
      <NextStepCard name={profile.name} step={step} today={coach.today} subjects={subjects} />
      {openCall ? <OpenCall call={openCall} /> : null}

      <ul className="mt-8 grid grid-cols-3 gap-2">
        {[
          { href: "/chat", icon: MessageCircle, label: t("quickChat") },
          { href: "/call", icon: Phone, label: t("quickCall") },
          { href: "/library", icon: FolderUp, label: t("quickUpload") },
        ].map(({ href, icon: Icon, label }) => (
          <li key={href}>
            <Link href={href} className="flex h-full min-h-22 flex-col justify-between gap-2 rounded-lg border p-3 leading-tight font-medium hover:bg-muted">
              <Icon aria-hidden className="size-5.5 text-primary" strokeWidth={1.75} />
              <span className="hyphens-auto">{label}</span>
            </Link>
          </li>
        ))}
      </ul>

      {dueCards > 0 ? (
        <div className="mt-3 flex items-center justify-between gap-3 rounded-lg border px-3 py-2.5">
          <span className="flex items-center gap-2.5 font-medium">
            <Layers aria-hidden className="size-5.5 text-primary" strokeWidth={1.75} />
            {t("cardsDue", { count: dueCards })}
          </span>
          <Button asChild size="sm">
            <Link href="/notes/cards">{t("practise")}</Link>
          </Button>
        </div>
      ) : null}

      {question ? <CoachQuestion question={question} subjects={subjects} topic={question === "study_time" ? step?.topic : undefined} subjectId={question === "study_time" ? step?.subjectId : null} /> : null}

      <Section
        title={t("plan")}
        action={
          <Link href="/plan" className="font-medium text-primary underline underline-offset-4">
            {t("wholePlan")}
          </Link>
        }
      >
        {upcoming.length === 0 && coach.exams.length === 0 ? (
          <p className="text-muted-foreground">{t("planEmpty")}</p>
        ) : (
          <MarginList>
            {coach.exams.slice(0, 2).map((exam) => (
              <MarginRow key={exam.id} margin={<span className="text-redpen">{shortDay(exam.date, format)}</span>}>
                <span className="font-medium">{exam.title}</span>
              </MarginRow>
            ))}
            {upcoming.map((item) => {
              const subject = subjects.find((candidate) => candidate.id === item.subjectId);
              return (
                <MarginRow key={item.id} margin={item.date ? shortDay(item.date, format) : "–"}>
                  <span className="font-medium">{item.topic}</span>
                  {subject ? <SubjectTag subject={subject} className="mt-0.5 flex text-sm text-muted-foreground" /> : null}
                </MarginRow>
              );
            })}
          </MarginList>
        )}
      </Section>

      <Section title={t("sessions")}>
        {sessions.length === 0 ? (
          <p className="text-muted-foreground">{t("sessionsEmpty")}</p>
        ) : (
          <MarginList>
            {sessions.map((session) => {
              const Icon = session.kind === "voice" ? Phone : MessageCircle;
              return (
                <MarginRow
                  key={session.id}
                  className="relative hover:bg-muted/60"
                  margin={format.dateTime(new Date(session.createdAt), { day: "numeric", month: "numeric" })}
                >
                  <Link href={`/sessions/${session.id}`} className="font-medium wrap-anywhere after:absolute after:inset-0">
                    {session.title ?? (session.status === "pending" ? t("writing") : t(session.kind === "voice" ? "untitledCall" : "untitledChat"))}
                  </Link>
                  <p className="mt-0.5 flex items-center gap-1.5 text-sm text-muted-foreground">
                    <Icon aria-hidden className="size-4" strokeWidth={1.75} />
                    {[t(session.kind === "voice" ? "call" : "chat"), ...session.topics.slice(0, 2)].join(", ")}
                  </p>
                </MarginRow>
              );
            })}
          </MarginList>
        )}
      </Section>
    </div>
  );
}

function currentTime(): Date {
  return new Date();
}

/** Whoever travels gets "today" and "at four" in the new time zone. */
async function followTimeZone(userId: string, known: string) {
  const zone = (await cookies()).get(TIME_ZONE_COOKIE)?.value;
  if (!zone || zone === known || safeTimeZone(zone) !== zone) return;
  const supabase = await createClient();
  after(async () => {
    await supabase.from("profiles").update({ timezone: zone }).eq("id", userId);
  });
}
