"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { requireUser } from "@/lib/auth";
import { type Snooze, snoozeUntil } from "@/lib/coach/questions";
import { COACH_QUESTIONS, type CoachQuestion } from "@/lib/coach/types";
import { getProfile } from "@/lib/data/profile";
import { zonedTimeToUtc } from "@/lib/dates";
import { log } from "@/lib/log";
import { createClient } from "@/lib/supabase/server";
import { savePlanningUpdate } from "@/lib/tutor/planning";

type Result = { ok: boolean };

const DEFAULT_TIME = "16:00";
const day = z.iso.date();
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);

function done(error: { message: string } | null, event: string, userId: string): Result {
  if (error) log.error(event, { userId, error: new Error(error.message) });
  revalidatePath("/plan");
  revalidatePath("/home");
  return { ok: !error };
}

// --- exams -------------------------------------------------------------------

const examInput = z.object({
  id: z.uuid().nullable(),
  title: z.string().trim().min(1).max(120),
  subjectId: z.uuid().nullable(),
  date: day,
});

export async function saveExam(raw: z.input<typeof examInput>): Promise<Result> {
  const user = await requireUser();
  const parsed = examInput.safeParse(raw);
  if (!parsed.success) return { ok: false };
  const { id, title, subjectId, date } = parsed.data;
  const supabase = await createClient();
  const values = { title, subject_id: subjectId, exam_date: date };
  const { error } = id
    ? await supabase.from("exams").update(values).eq("id", id)
    : await supabase.from("exams").insert({ ...values, user_id: user.id });
  return done(error, "plan.exam_failed", user.id);
}

export async function deleteExam(rawId: string): Promise<Result> {
  const user = await requireUser();
  const id = z.uuid().safeParse(rawId);
  if (!id.success) return { ok: false };
  const supabase = await createClient();
  const { error } = await supabase.from("exams").delete().eq("id", id.data);
  return done(error, "plan.exam_failed", user.id);
}

// --- study sessions ----------------------------------------------------------

const itemInput = z.object({
  id: z.uuid().nullable(),
  topic: z.string().trim().min(1).max(200),
  subjectId: z.uuid().nullable(),
  examId: z.uuid().nullable().default(null),
  date: day.nullable(),
  time: time.nullable(),
  reason: z.enum(["weak", "mistake", "exam", "review"]).nullable().default(null),
});

export type PlanItemInput = z.input<typeof itemInput>;

export async function savePlanItem(raw: PlanItemInput): Promise<Result> {
  const user = await requireUser();
  const parsed = itemInput.safeParse(raw);
  if (!parsed.success) return { ok: false };
  const { id, topic, subjectId, examId, date, time: clock, reason } = parsed.data;
  const [supabase, profile] = await Promise.all([createClient(), getProfile()]);
  const planned = {
    topic,
    subject_id: subjectId,
    planned_at: date ? zonedTimeToUtc(date, clock ?? DEFAULT_TIME, profile.timezone).toISOString() : null,
  };
  const { error } = id
    ? await supabase.from("study_plan_items").update(planned).eq("id", id)
    : await supabase
        .from("study_plan_items")
        .insert({ ...planned, user_id: user.id, exam_id: examId, reason, origin: reason ? "coach" : "student" });
  return done(error, "plan.item_failed", user.id);
}

export async function setPlanItemStatus(rawId: string, rawStatus: "planned" | "done"): Promise<Result> {
  const user = await requireUser();
  const id = z.uuid().safeParse(rawId);
  const status = z.enum(["planned", "done"]).safeParse(rawStatus);
  if (!id.success || !status.success) return { ok: false };
  const supabase = await createClient();
  const { error } = await supabase.from("study_plan_items").update({ status: status.data }).eq("id", id.data);
  return done(error, "plan.item_failed", user.id);
}

export async function deletePlanItem(rawId: string): Promise<Result> {
  const user = await requireUser();
  const id = z.uuid().safeParse(rawId);
  if (!id.success) return { ok: false };
  const supabase = await createClient();
  const { error } = await supabase.from("study_plan_items").delete().eq("id", id.data);
  return done(error, "plan.item_failed", user.id);
}

/** "Not now" on a suggestion. The coach leaves that topic alone for two weeks. */
export async function declineSuggestion(raw: { topic: string; subjectId: string | null; reason: "weak" | "mistake" | "exam" | "review" }): Promise<Result> {
  const user = await requireUser();
  const parsed = itemInput.pick({ topic: true, subjectId: true, reason: true }).safeParse(raw);
  if (!parsed.success) return { ok: false };
  const supabase = await createClient();
  const { error } = await supabase.from("study_plan_items").insert({
    user_id: user.id,
    topic: parsed.data.topic,
    subject_id: parsed.data.subjectId,
    reason: parsed.data.reason,
    status: "skipped",
    origin: "coach",
  });
  return done(error, "plan.item_failed", user.id);
}

// --- the coach's question ------------------------------------------------------

const answerInput = z.object({
  subject: z.string().trim().max(60).nullable(),
  topic: z.string().trim().max(200).nullable(),
  examTitle: z.string().trim().max(120).nullable(),
  examDate: day.nullable(),
  date: day.nullable(),
  time: time.nullable(),
});

export async function answerCoach(raw: z.input<typeof answerInput>): Promise<Result> {
  const user = await requireUser();
  const parsed = answerInput.safeParse(raw);
  if (!parsed.success) return { ok: false };
  const { subject, topic, examTitle, examDate, date, time: clock } = parsed.data;
  try {
    const result = await savePlanningUpdate(
      user.id,
      {
        subject: subject || undefined,
        next_topic: topic || undefined,
        exam_title: examTitle || undefined,
        exam_date: examDate ?? undefined,
        study_date: date ?? undefined,
        study_time: clock ?? undefined,
      },
      "student",
    );
    revalidatePath("/", "layout");
    return { ok: result.examSaved || result.planSaved };
  } catch (error) {
    log.error("coach.answer_failed", { userId: user.id, error });
    return { ok: false };
  }
}

/** "Not now": this question stays quiet for a week, the others until tomorrow. */
export async function snoozeCoach(rawQuestion: CoachQuestion): Promise<Result> {
  const user = await requireUser();
  const question = z.enum(COACH_QUESTIONS).safeParse(rawQuestion);
  if (!question.success) return { ok: false };
  const [supabase, profile] = await Promise.all([createClient(), getProfile()]);
  const snooze: Snooze = { ...profile.coachSnooze, [question.data]: snoozeUntil(new Date()) };
  const { error } = await supabase.from("profiles").update({ coach_snooze: snooze }).eq("id", user.id);
  if (!error) log.info("coach.snoozed", { userId: user.id, question: question.data });
  return done(error, "coach.snooze_failed", user.id);
}
