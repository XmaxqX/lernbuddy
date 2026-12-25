import "server-only";

import { localDate } from "../dates";
import { log } from "../log";
import { createAdminClient } from "../supabase/admin";
import { buildKnowledgeSummary } from "./knowledge-summary";

/** Rewrites the short knowledge profile from the current notes. Runs after every change to them. */
export async function refreshKnowledgeSummary(userId: string): Promise<void> {
  const admin = createAdminClient();
  const [profile, topics, notes, last] = await Promise.all([
    admin.from("profiles").select("timezone").eq("id", userId).single(),
    admin.from("topic_mastery").select("topic, score, trend, subjects(name)").eq("user_id", userId).order("last_practiced_at", { ascending: false }).limit(40),
    admin
      .from("study_notes")
      .select("topic, type, content, occurrences")
      .eq("user_id", userId)
      .eq("resolved", false)
      .in("type", ["mistake", "open_question"])
      .order("occurrences", { ascending: false })
      .order("updated_at", { ascending: false })
      .limit(20),
    admin
      .from("session_summaries")
      .select("kind, summary, next_step, created_at")
      .eq("user_id", userId)
      .eq("status", "ready")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);
  const error = profile.error ?? topics.error ?? notes.error ?? last.error;
  if (error) throw new Error(error.message);

  const summary = buildKnowledgeSummary({
    topics: (topics.data ?? []).map((row) => ({ subject: row.subjects?.name ?? null, topic: row.topic, score: row.score, trend: row.trend })),
    mistakes: (notes.data ?? []).filter((note) => note.type === "mistake"),
    openQuestions: (notes.data ?? []).filter((note) => note.type === "open_question"),
    lastSession: last.data?.summary
      ? {
          date: localDate(new Date(last.data.created_at), profile.data?.timezone ?? "Europe/Vienna"),
          kind: last.data.kind,
          summary: last.data.summary,
          nextStep: last.data.next_step,
        }
      : null,
  });
  const { error: updateError } = await admin.from("profiles").update({ knowledge_summary: summary }).eq("id", userId);
  if (updateError) throw new Error(updateError.message);
}

/** For places where the student's own change must not fail because of this. */
export async function refreshKnowledgeSummaryQuietly(userId: string): Promise<void> {
  await refreshKnowledgeSummary(userId).catch((error: unknown) => log.error("notes.refresh_failed", { userId, error }));
}
