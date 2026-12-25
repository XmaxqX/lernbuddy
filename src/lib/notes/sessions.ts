import "server-only";

import { enqueueJob } from "../jobs/queue";
import { log } from "../log";
import { createAdminClient } from "../supabase/admin";

export type SessionKind = "chat" | "voice";

/** A single question is an answer, not a session worth writing notes about. */
const MIN_MESSAGES = 2;

/**
 * A study session is over: opens its summary and lets the notes job write it.
 * Returns the id of the summary page.
 */
export async function noteSession(userId: string, kind: SessionKind, sourceId: string): Promise<string> {
  const { data, error } = await createAdminClient().rpc("open_session_summary", { p_user_id: userId, p_kind: kind, p_source_id: sourceId });
  if (error) throw new Error(error.message);
  if (data.status === "pending") {
    await enqueueJob("session_notes", userId, data.id);
    log.info("notes.requested", { userId, kind, summaryId: data.id });
  }
  return data.id;
}

/** The student leaves a chat or presses "Done". Null if there is nothing new to note. */
export async function closeChat(userId: string, threadId: string): Promise<string | null> {
  const admin = createAdminClient();
  const { data: thread, error } = await admin.from("chat_threads").select("id, noted_until").eq("id", threadId).eq("user_id", userId).maybeSingle();
  if (error) throw new Error(error.message);
  if (!thread) return null;
  let messages = admin.from("chat_messages").select("id", { count: "exact", head: true }).eq("thread_id", threadId).eq("role", "student");
  if (thread.noted_until) messages = messages.gt("created_at", thread.noted_until);
  const { count, error: countError } = await messages;
  if (countError) throw new Error(countError.message);
  if ((count ?? 0) >= MIN_MESSAGES) return noteSession(userId, "chat", threadId);

  // Nothing new since the last notes: show those.
  const { data: last } = await admin
    .from("session_summaries")
    .select("id")
    .eq("user_id", userId)
    .eq("source_id", threadId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return last?.id ?? null;
}

/** Idle chats and calls whose browser disappeared. From the cron job, and when the student opens the app. */
export async function noteForgottenSessions(userId?: string): Promise<number> {
  const { data, error } = await createAdminClient().rpc("sessions_to_note", { p_user_id: userId });
  if (error) {
    log.error("notes.sweep_failed", { error: new Error(error.message) });
    return 0;
  }
  for (const row of data) {
    await noteSession(row.user_id, row.kind, row.source_id).catch((cause: unknown) => log.error("notes.sweep_failed", { error: cause }));
  }
  return data.length;
}
