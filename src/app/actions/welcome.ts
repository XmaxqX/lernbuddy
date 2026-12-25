"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { getLocale } from "next-intl/server";
import { z } from "zod";

import { safeTimeZone, TIME_ZONE_COOKIE } from "@/i18n/config";
import { requireUser } from "@/lib/auth";
import { createSubject } from "@/lib/data/subjects";
import { log } from "@/lib/log";
import { createClient } from "@/lib/supabase/server";
import { LEARNING_MODES } from "@/lib/tutor/modes";
import { savePlanningUpdate } from "@/lib/tutor/planning";

/** Age and transcription, both confirmed in the form. The time comes from the server. */
export async function giveConsent(): Promise<{ ok: boolean }> {
  const user = await requireUser();
  const supabase = await createClient();
  const { error } = await supabase.from("profiles").update({ consent_at: new Date().toISOString() }).eq("id", user.id);
  if (error) {
    log.error("welcome.consent_failed", { userId: user.id, error: new Error(error.message) });
    return { ok: false };
  }
  log.info("welcome.consent", { userId: user.id });
  return { ok: true };
}

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((value) => value || null);
const day = z.iso.date().nullable();

const answers = z.object({
  name: optionalText(80),
  level: optionalText(80),
  subjects: z.array(z.string().trim().min(1).max(60)).max(20),
  goal: optionalText(200),
  exam: z.object({ title: optionalText(120), subject: optionalText(60), date: day }),
  study: z.object({ date: day, time: z.string().regex(/^\d{2}:\d{2}$/).nullable() }),
  mode: z.enum(LEARNING_MODES),
  language: z.enum(["de", "en"]),
});

export type WelcomeAnswers = z.input<typeof answers>;

/** Saves whatever was answered. Skipping everything is fine too. */
export async function finishWelcome(raw: WelcomeAnswers): Promise<{ ok: boolean }> {
  const user = await requireUser();
  const parsed = answers.safeParse(raw);
  if (!parsed.success) return { ok: false };
  const { name, level, subjects, goal, exam, study, mode, language } = parsed.data;
  const [supabase, locale, cookieStore] = await Promise.all([createClient(), getLocale(), cookies()]);

  try {
    const { error } = await supabase
      .from("profiles")
      .update({
        display_name: name,
        school_level: level,
        learning_goal: goal,
        preferred_mode: mode,
        tutor_language: language,
        ui_language: locale,
        // Before the plan is saved: "tomorrow at four" depends on it.
        timezone: safeTimeZone(cookieStore.get(TIME_ZONE_COOKIE)?.value),
        onboarded_at: new Date().toISOString(),
      })
      .eq("id", user.id);
    if (error) throw new Error(error.message);

    for (const subject of new Set(subjects)) await createSubject(user.id, subject);
    const subject = exam.subject ?? (subjects.length === 1 ? subjects[0] : null);
    if (exam.date || goal || study.date) {
      await savePlanningUpdate(
        user.id,
        {
          subject: subject ?? undefined,
          exam_title: exam.date ? (exam.title ?? undefined) : undefined,
          exam_date: exam.date ?? undefined,
          next_topic: goal ?? undefined,
          study_date: study.date ?? undefined,
          study_time: study.time ?? undefined,
        },
        "student",
      );
    }
  } catch (error) {
    log.error("welcome.save_failed", { userId: user.id, error });
    return { ok: false };
  }
  log.info("welcome.finished", { userId: user.id, subjects: subjects.length, exam: Boolean(exam.date), goal: Boolean(goal), study: Boolean(study.date) });
  revalidatePath("/", "layout");
  return { ok: true };
}
