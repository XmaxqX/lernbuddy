"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { requireUser } from "@/lib/auth";
import { log } from "@/lib/log";
import { enqueueJob } from "@/lib/jobs/queue";
import { refreshKnowledgeSummaryQuietly } from "@/lib/notes/refresh";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

type Result = { ok: boolean };

async function done(error: { message: string } | null, userId: string, touchesProfile = true): Promise<Result> {
  if (error) {
    log.error("notes.change_failed", { userId, error: new Error(error.message) });
    return { ok: false };
  }
  // What the student changes, the tutor should know in the next session.
  if (touchesProfile) await refreshKnowledgeSummaryQuietly(userId);
  revalidatePath("/notes", "layout");
  return { ok: true };
}

const noteInput = z.object({
  id: z.uuid().nullable(),
  subjectId: z.uuid().nullable(),
  topic: z.string().trim().min(1).max(120),
  type: z.enum(["summary", "mistake", "takeaway", "open_question"]),
  content: z.string().trim().min(1).max(4000),
  example: z
    .string()
    .trim()
    .max(2000)
    .nullable()
    .transform((value) => value || null),
});

export type NoteInput = z.input<typeof noteInput>;

/** Once a student has touched a note, the tutor leaves its words alone. */
export async function saveNote(raw: NoteInput): Promise<Result> {
  const user = await requireUser();
  const parsed = noteInput.safeParse(raw);
  if (!parsed.success) return { ok: false };
  const { id, subjectId, topic, type, content, example } = parsed.data;
  const supabase = await createClient();
  const edited_at = new Date().toISOString();
  const { error } = id
    ? await supabase.from("study_notes").update({ content, example, edited_at }).eq("id", id)
    : await supabase.from("study_notes").insert({ user_id: user.id, subject_id: subjectId, topic, type, content, example, edited_at });
  return done(error, user.id);
}

export async function setNoteResolved(rawId: string, resolved: boolean): Promise<Result> {
  const user = await requireUser();
  const id = z.uuid().safeParse(rawId);
  if (!id.success) return { ok: false };
  const supabase = await createClient();
  const { error } = await supabase.from("study_notes").update({ resolved: Boolean(resolved) }).eq("id", id.data);
  return done(error, user.id);
}

export async function deleteNote(rawId: string): Promise<Result> {
  const user = await requireUser();
  const id = z.uuid().safeParse(rawId);
  if (!id.success) return { ok: false };
  const supabase = await createClient();
  const { error } = await supabase.from("study_notes").delete().eq("id", id.data);
  return done(error, user.id);
}

/** Notes, cards and mastery of one topic. */
export async function deleteTopic(raw: { subjectId: string | null; topic: string }): Promise<Result> {
  const user = await requireUser();
  const parsed = noteInput.pick({ subjectId: true, topic: true }).safeParse(raw);
  if (!parsed.success) return { ok: false };
  const { subjectId, topic } = parsed.data;
  const supabase = await createClient();
  for (const table of ["study_notes", "flashcards", "topic_mastery"] as const) {
    let rows = supabase.from(table).delete().eq("topic", topic);
    rows = subjectId ? rows.eq("subject_id", subjectId) : rows.is("subject_id", null);
    const { error } = await rows;
    if (error) return done(error, user.id);
  }
  return done(null, user.id);
}

const cardInput = z.object({
  id: z.uuid().nullable(),
  subjectId: z.uuid().nullable(),
  topic: z.string().trim().min(1).max(120),
  question: z.string().trim().min(1).max(1000),
  answer: z.string().trim().min(1).max(2000),
});

export async function saveCard(raw: z.input<typeof cardInput>): Promise<Result> {
  const user = await requireUser();
  const parsed = cardInput.safeParse(raw);
  if (!parsed.success) return { ok: false };
  const { id, subjectId, topic, question, answer } = parsed.data;
  const supabase = await createClient();
  const edited_at = new Date().toISOString();
  const { error } = id
    ? await supabase.from("flashcards").update({ question, answer, edited_at }).eq("id", id)
    : await supabase.from("flashcards").insert({ user_id: user.id, subject_id: subjectId, topic, question, answer, edited_at });
  return done(error, user.id, false);
}

export async function deleteCard(rawId: string): Promise<Result> {
  const user = await requireUser();
  const id = z.uuid().safeParse(rawId);
  if (!id.success) return { ok: false };
  const supabase = await createClient();
  const { error } = await supabase.from("flashcards").delete().eq("id", id.data);
  return done(error, user.id, false);
}

export async function reviewCard(rawId: string, knewIt: boolean): Promise<Result> {
  await requireUser();
  const id = z.uuid().safeParse(rawId);
  if (!id.success) return { ok: false };
  const supabase = await createClient();
  const { error } = await supabase.rpc("review_flashcard", { p_flashcard_id: id.data, p_knew_it: Boolean(knewIt) });
  return { ok: !error };
}

/** For a summary that failed: one more try. */
export async function retryNotes(rawId: string): Promise<Result> {
  const user = await requireUser();
  const id = z.uuid().safeParse(rawId);
  if (!id.success) return { ok: false };
  const { data, error } = await createAdminClient()
    .from("session_summaries")
    .update({ status: "pending" })
    .eq("id", id.data)
    .eq("user_id", user.id)
    .eq("status", "failed")
    .select("id")
    .maybeSingle();
  if (error || !data) return { ok: false };
  await enqueueJob("session_notes", user.id, data.id);
  revalidatePath(`/sessions/${data.id}`);
  return { ok: true };
}
