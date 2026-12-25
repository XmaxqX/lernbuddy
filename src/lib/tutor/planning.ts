import "server-only";

import { z } from "zod";

import { addDays, localDate, zonedTimeToUtc } from "../dates";
import { log } from "../log";
import { pickCover } from "../subjects";
import { createAdminClient } from "../supabase/admin";

const text = (max: number) =>
  z
    .string()
    .nullish()
    .transform((value) => value?.trim().slice(0, max) || undefined);

/** What a student mentions about their plans, in chat, on a call or in a form. */
export const planningUpdateSchema = z.object({
  subject: text(60).describe("School subject, e.g. Mathematik"),
  next_topic: text(200).describe("What the student wants to learn next"),
  exam_title: text(120).describe("Name of the exam or test, e.g. Mathe-Schularbeit"),
  exam_date: text(10).describe("Date of the exam as YYYY-MM-DD"),
  study_date: text(10).describe("Day the student wants to study next as YYYY-MM-DD"),
  study_time: text(5).describe("Time of day for that as HH:MM, 24 hours. Leave out if not mentioned."),
});

export type PlanningUpdate = z.output<typeof planningUpdateSchema>;

export interface PlanningResult {
  examSaved: boolean;
  planSaved: boolean;
  /** In English, for the model: what was saved and what wasn't. */
  message: string;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Dates come from a model, so they are checked before they end up in a calendar. */
export function checkedDate(value: string | undefined, today: string): string | null {
  if (!value || !DATE.test(value)) return null;
  const parsed = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) return null;
  return value >= today && value <= addDays(today, 730) ? value : null;
}

export async function savePlanningUpdate(
  userId: string,
  update: PlanningUpdate,
  origin: "student" | "tutor",
): Promise<PlanningResult> {
  const admin = createAdminClient();
  const { data: profile, error: profileError } = await admin.from("profiles").select("timezone").eq("id", userId).single();
  if (profileError) throw new Error(profileError.message);
  const today = localDate(new Date(), profile.timezone);

  const subjectId = update.subject ? await findOrCreateSubject(userId, update.subject) : null;
  const notes: string[] = [];

  const examDate = checkedDate(update.exam_date, today);
  let examId: string | null = null;
  if (examDate) {
    const title = update.exam_title ?? update.subject ?? "Prüfung";
    let same = admin.from("exams").select("id").eq("user_id", userId).eq("exam_date", examDate);
    same = subjectId ? same.eq("subject_id", subjectId) : same.is("subject_id", null);
    const { data: existing } = await same.limit(1).maybeSingle();
    if (existing) {
      examId = existing.id;
      if (update.exam_title) await admin.from("exams").update({ title }).eq("id", existing.id);
    } else {
      const { data, error } = await admin
        .from("exams")
        .insert({ user_id: userId, subject_id: subjectId, title, exam_date: examDate })
        .select("id")
        .single();
      if (error) throw new Error(error.message);
      examId = data.id;
    }
    notes.push(`Saved exam "${title}" on ${examDate}.`);
  } else if (update.exam_date || update.exam_title) {
    notes.push("The exam was not saved: ask for the exact date, it has to be today or later.");
  }

  const studyDate = checkedDate(update.study_date, today);
  const time = update.study_time && TIME.test(update.study_time) ? update.study_time : null;
  const plannedAt = studyDate ? zonedTimeToUtc(studyDate, time ?? "16:00", profile.timezone).toISOString() : null;
  const topic = update.next_topic ?? (studyDate ? (update.subject ?? null) : null);
  let planSaved = false;
  if (topic) {
    const { data: open } = await admin
      .from("study_plan_items")
      .select("id, planned_at")
      .eq("user_id", userId)
      .in("status", ["planned", "suggested"])
      .ilike("topic", topic.replace(/[\\%_]/g, "\\$&"))
      .limit(1)
      .maybeSingle();
    const { error } = open
      ? await admin
          .from("study_plan_items")
          .update({ status: "planned", planned_at: plannedAt ?? open.planned_at, ...(subjectId ? { subject_id: subjectId } : {}) })
          .eq("id", open.id)
      : await admin
          .from("study_plan_items")
          .insert({ user_id: userId, subject_id: subjectId, exam_id: examId, topic, planned_at: plannedAt, origin });
    if (error) throw new Error(error.message);
    planSaved = true;
    notes.push(`Saved "${topic}" to the study plan${plannedAt ? ` for ${studyDate}${time ? ` at ${time}` : ""}` : ""}.`);
  } else if (update.study_date || update.study_time) {
    notes.push("The study time was not saved: ask which topic and which day.");
  }

  log.info("plan.updated", { userId, origin, exam: Boolean(examId), plan: planSaved });
  return { examSaved: Boolean(examId), planSaved, message: notes.join(" ") || "Nothing to save." };
}

export async function findOrCreateSubject(userId: string, rawName: string): Promise<string | null> {
  const name = rawName.trim().replace(/\s+/g, " ").slice(0, 60);
  if (!name) return null;
  const admin = createAdminClient();
  const { data: subjects, error } = await admin.from("subjects").select("id, name, color").eq("user_id", userId);
  if (error) throw new Error(error.message);
  const existing = matchSubject(name, subjects);
  if (existing) return existing.id;
  if (subjects.length >= 30) return null; // a talkative model shouldn't fill the shelf
  const { data, error: insertError } = await admin
    .from("subjects")
    .insert({ user_id: userId, name, color: pickCover(name, subjects.map((subject) => subject.color)) })
    .select("id")
    .single();
  if (insertError?.code === "23505") return findOrCreateSubject(userId, name);
  if (insertError) throw new Error(insertError.message);
  return data.id;
}

/** "Mathe" and "Mathematik" are the same exercise book. */
export function matchSubject<T extends { name: string }>(name: string, subjects: T[]): T | undefined {
  const normal = (value: string) => value.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  const wanted = normal(name);
  return (
    subjects.find((subject) => normal(subject.name) === wanted) ??
    subjects.find((subject) => {
      const other = normal(subject.name);
      const [short, long] = other.length < wanted.length ? [other, wanted] : [wanted, other];
      return short.length >= 4 && long.startsWith(short);
    })
  );
}
