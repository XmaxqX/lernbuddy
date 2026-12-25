import "server-only";

import { after } from "next/server";

import { ApiError } from "../api";
import { serverEnv } from "../env";
import { log } from "../log";
import { noteSession } from "../notes/sessions";
import { createAdminClient } from "../supabase/admin";
import type { Database } from "../supabase/database.types";
import { loadMaterialContext, loadStudentContext } from "../tutor/context";
import type { LearningMode } from "../tutor/modes";
import { isCue } from "./cues";
import { greeting } from "./greeting";
import { type ProviderCall, VOICE_PRICE_PER_MINUTE, type VoiceProvider, voiceProvider } from "./provider";
import { type CallState, type CallTurn, type EndReason, isOpen, TURNS_PER_CONNECTION, type VoiceConnection, type VoiceProviderId } from "./types";

export type VoiceSessionRow = Database["public"]["Tables"]["voice_sessions"]["Row"];

/** The same numbers as in voice_rules() in the database, which has the last word. */
const GRACE_SECONDS = 10 * 60;
const REFUND_BELOW_SECONDS = 3 * 60;

/** More open connections than this for one call means somebody shares it. */
const MAX_LIVE_CONNECTIONS = 2;

export function toCallState(session: VoiceSessionRow): CallState {
  const { status } = session;
  return {
    id: session.id,
    status,
    mode: session.mode,
    language: session.language === "en" ? "en" : "de",
    remainingSeconds: Math.max(0, Math.ceil(session.limit_seconds - Number(session.connected_seconds))),
    resumeSeconds:
      status === "paused" && session.disconnected_at
        ? Math.max(0, Math.round(GRACE_SECONDS - (Date.now() - Date.parse(session.disconnected_at)) / 1000))
        : null,
    endReason: session.end_reason as EndReason | null,
    refunded: session.credit_state === "refunded",
  };
}

/** Errors the SQL functions raise on purpose, as answers for the browser. */
function toApiError(error: { message: string; code?: string }): Error {
  switch (error.message) {
    case "open_session":
      return new ApiError("openCall", 409);
    case "insufficient_credits":
      return new ApiError("noCredits", 402);
    case "superseded":
      return new ApiError("superseded", 409);
    case "session_closed":
    case "grace_expired":
    case "time_used_up":
      return new ApiError("callOver", 410);
    case "not_found":
      return new ApiError("notFound", 404);
    default:
      return new Error(error.message);
  }
}

async function loadSession(sessionId: string, userId: string): Promise<VoiceSessionRow> {
  const { data, error } = await createAdminClient()
    .from("voice_sessions")
    .select("*")
    .eq("id", sessionId)
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new ApiError("notFound", 404);
  return data;
}

// ---------------------------------------------------------------------------
// Starting and reconnecting
// ---------------------------------------------------------------------------

export interface StartInput {
  requestId: string;
  mode: LearningMode;
  language: "de" | "en";
  subjectId: string | null;
  topic: string | null;
  documentIds: string[];
}

export interface OpenedCall {
  state: CallState;
  connection: VoiceConnection;
}

/** Reserves a credit and gets the tutor on the line. If that fails, the credit comes straight back. */
export async function startCall(userId: string, input: StartInput): Promise<OpenedCall> {
  // First, so that a missing key never costs a credit.
  const provider = voiceProvider();
  await sweepCalls(userId);

  const admin = createAdminClient();
  const { data: subject } = input.subjectId
    ? await admin.from("subjects").select("id").eq("id", input.subjectId).eq("user_id", userId).maybeSingle()
    : { data: null };

  const { data: session, error } = await admin.rpc("voice_reserve_session", {
    p_user_id: userId,
    p_request_id: input.requestId,
    p_provider: provider.id,
    p_mode: input.mode,
    p_language: input.language,
    p_subject_id: subject?.id,
    p_topic: input.topic ?? undefined,
    p_document_ids: input.documentIds,
    p_limit_seconds: serverEnv().VOICE_SESSION_SECONDS,
  });
  if (error) throw toApiError(error);
  // The same click arrived twice, and the first one is already over.
  if (!isOpen(session.status)) throw new ApiError("callOver", 410);
  log.info("credits.reserved", { userId, sessionId: session.id });

  try {
    return { state: toCallState(session), connection: await openConnection(provider, session, false) };
  } catch (cause) {
    log.error("voice.connect_failed", { userId, sessionId: session.id, provider: provider.id, error: cause });
    await endCall(userId, session.id, "provider_error");
    throw new ApiError("voiceUnavailable", 502);
  }
}

/** Continues an interrupted call: same session, same credit, the time that is left. */
export async function reconnectCall(userId: string, sessionId: string, turns: CallTurn[]): Promise<OpenedCall> {
  const before = await loadSession(sessionId, userId);
  await saveTurns(userId, sessionId, turns);
  if (!isOpen(before.status)) throw new ApiError("callOver", 410);
  const provider = voiceProvider(before.provider);

  const earlier = await askProvider(before);
  if (earlier.filter((call) => call.live).length >= MAX_LIVE_CONNECTIONS) {
    log.warn("voice.too_many_connections", { userId, sessionId });
    throw new ApiError("stillConnected", 409);
  }

  const { data: session, error } = await createAdminClient().rpc("voice_prepare_reconnect", {
    p_session_id: sessionId,
    p_user_id: userId,
    p_provider_seconds: earlier.length > 0 ? sum(earlier.map((call) => call.seconds)) : undefined,
  });
  if (error) {
    if (error.message === "grace_expired") await endCall(userId, sessionId, "grace_expired");
    if (error.message === "time_used_up") await endCall(userId, sessionId, "time_limit");
    throw toApiError(error);
  }

  try {
    const connection = await openConnection(provider, session, true);
    log.info("voice.reconnecting", { userId, sessionId, attempt: session.reconnect_count });
    return { state: toCallState(session), connection };
  } catch (cause) {
    // The session stays open. The student can try again until the ten minutes are over.
    log.error("voice.reconnect_failed", { userId, sessionId, provider: provider.id, error: cause });
    throw new ApiError("voiceUnavailable", 502);
  }
}

async function openConnection(provider: VoiceProvider, session: VoiceSessionRow, resumed: boolean): Promise<VoiceConnection> {
  const language = session.language === "en" ? "en" : "de";
  const [student, material, earlier] = await Promise.all([
    loadStudentContext(session.user_id),
    loadMaterialContext(session.user_id, session.document_ids),
    resumed ? transcriptSoFar(session.id) : "",
  ]);
  const onlyDocument = material.documents.length === 1 ? material.documents[0] : null;
  const minted = await provider.connect({
    sessionId: session.id,
    greeting: greeting({
      language,
      name: student.name,
      mode: session.mode,
      topic: session.topic ?? onlyDocument?.topic ?? null,
      firstCall: !student.knowledgeSummary,
      resumed: resumed && earlier !== "",
    }),
    language,
    mode: session.mode,
    student,
    topic: session.topic,
    material,
    earlier,
    remainingSeconds: session.limit_seconds - Number(session.connected_seconds),
  });

  const { data: attached, error } = await createAdminClient().rpc("voice_attach_conversation", {
    p_session_id: session.id,
    p_user_id: session.user_id,
    p_conversation_id: minted.conversationId,
  });
  if (error) throw toApiError(error);
  return {
    ...minted,
    provider: provider.id,
    language,
    firstSeq: attached.provider_conversation_ids.indexOf(minted.conversationId) * TURNS_PER_CONNECTION,
  };
}

// ---------------------------------------------------------------------------
// During the call
// ---------------------------------------------------------------------------

export interface Beat {
  /** open = just connected, beat = still connected, close = connection gone. */
  event: "open" | "beat" | "close";
  conversationId: string;
  turns: CallTurn[];
}

/** Counts connected time and keeps the transcript. The answer tells the browser how much time is left. */
export async function beatCall(userId: string, sessionId: string, { event, conversationId, turns }: Beat): Promise<CallState> {
  await saveTurns(userId, sessionId, turns);
  const { data: session, error } = await createAdminClient().rpc("voice_heartbeat", {
    p_session_id: sessionId,
    p_user_id: userId,
    p_connected: event !== "close",
    p_conversation_id: conversationId,
  });
  if (error) throw toApiError(error);

  const fields = { userId, sessionId, connectedSeconds: Math.round(Number(session.connected_seconds)) };
  if (!isOpen(session.status)) await afterEnd(session);
  else if (event === "open") log.info("voice.connected", fields);
  else if (event === "close") log.info("voice.interrupted", fields);
  return toCallState(session);
}

export async function setCallMode(userId: string, sessionId: string, mode: LearningMode): Promise<void> {
  const { data, error } = await createAdminClient()
    .from("voice_sessions")
    .update({ mode })
    .eq("id", sessionId)
    .eq("user_id", userId)
    .in("status", ["reserved", "active", "paused"])
    .select("id")
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new ApiError("callOver", 410);
  log.info("voice.mode", { userId, sessionId, mode });
}

async function saveTurns(userId: string, sessionId: string, turns: CallTurn[]): Promise<void> {
  const rows = turns
    .map((turn) => ({ ...turn, text: turn.text.trim().slice(0, 8000) }))
    .filter((turn) => turn.text && !isCue(turn.text))
    .map(({ seq, role, text }) => ({ user_id: userId, voice_session_id: sessionId, seq, role, content: text }));
  if (rows.length === 0) return;
  // The latest version of a turn wins: an interrupted sentence gets shortened afterwards.
  const { error } = await createAdminClient().from("transcripts").upsert(rows, { onConflict: "voice_session_id,seq" });
  // A foreign key error means this isn't the student's call.
  if (error) throw error.code === "23503" ? new ApiError("notFound", 404) : new Error(error.message);
}

export async function getTranscript(sessionId: string): Promise<CallTurn[]> {
  const { data, error } = await createAdminClient()
    .from("transcripts")
    .select("seq, role, content")
    .eq("voice_session_id", sessionId)
    .order("seq")
    .limit(5000);
  if (error) throw new Error(error.message);
  return data.map((row) => ({ seq: row.seq, role: row.role === "student" ? "student" : "tutor", text: row.content }));
}

const EARLIER_CHARACTERS = 6000;

/** The end of the conversation so far, for the tutor who picks up again. */
async function transcriptSoFar(sessionId: string): Promise<string> {
  const turns = await getTranscript(sessionId);
  const lines = turns.map((turn) => `${turn.role === "student" ? "Student" : "You"}: ${turn.text}`).join("\n");
  if (lines.length <= EARLIER_CHARACTERS) return lines;
  const tail = lines.slice(-EARLIER_CHARACTERS);
  return `(earlier part left out)\n${tail.slice(tail.indexOf("\n") + 1)}`;
}

// ---------------------------------------------------------------------------
// Ending
// ---------------------------------------------------------------------------

/** Closes a call and settles its credit. Safe to call twice. */
export async function endCall(userId: string, sessionId: string, reason: EndReason, turns: CallTurn[] = []): Promise<CallState> {
  await saveTurns(userId, sessionId, turns);
  const session = await loadSession(sessionId, userId);
  if (!isOpen(session.status)) {
    // The heartbeat closed it at the limit. Now the goodbye is in the transcript too.
    await requestNotes(session);
    return toCallState(session);
  }

  // Before giving a credit back, check with the provider that the call really was short.
  let providerSeconds: number | undefined;
  if (session.started_at && Number(session.connected_seconds) < REFUND_BELOW_SECONDS && reason !== "time_limit") {
    const calls = await askProvider(session);
    if (calls.length > 0) providerSeconds = sum(calls.map((call) => call.seconds));
  }

  const { data: closed, error } = await createAdminClient().rpc("voice_end_session", {
    p_session_id: sessionId,
    p_user_id: userId,
    p_reason: reason,
    p_provider_seconds: providerSeconds,
  });
  if (error) throw toApiError(error);
  await afterEnd(closed);
  await requestNotes(closed);
  return toCallState(closed);
}

/** Shorter calls have nothing to remember. The same number is in sessions_to_note(). */
const NOTES_FROM_SECONDS = 20;

async function requestNotes(session: VoiceSessionRow): Promise<void> {
  if (Number(session.connected_seconds) < NOTES_FROM_SECONDS) return;
  await noteSession(session.user_id, "voice", session.id).catch((error: unknown) =>
    log.error("notes.request_failed", { sessionId: session.id, error }),
  );
}

/** Runs whenever a session is found closed. Every step may happen twice without harm. */
async function afterEnd(session: VoiceSessionRow): Promise<void> {
  log.info("voice.ended", {
    userId: session.user_id,
    sessionId: session.id,
    reason: session.end_reason,
    status: session.status,
    credit: session.credit_state,
    connectedSeconds: Math.round(Number(session.connected_seconds)),
    providerSeconds: session.provider_seconds,
    reconnects: session.reconnect_count,
  });
  await saveUsage(session);

  const conversationId = session.provider_conversation_id;
  const provider = configuredProvider(session.provider);
  if (!conversationId || !session.started_at || !provider?.hangUp) return;
  after(async () => {
    // At the limit the tutor is still saying goodbye.
    if (session.end_reason === "time_limit") await new Promise((resolve) => setTimeout(resolve, 40_000));
    const done = await provider.hangUp?.(conversationId).catch(() => false);
    log.info("voice.hung_up", { sessionId: session.id, done });
  });
}

/** Ends calls nobody came back to. Runs before every start, on pages that show credits, and from the cron job. */
export async function sweepCalls(userId?: string): Promise<number> {
  const { data: due, error } = await createAdminClient().rpc("voice_sessions_due", { p_user_id: userId });
  if (error) {
    log.error("voice.sweep_failed", { error: new Error(error.message) });
    return 0;
  }
  const results = await Promise.allSettled(due.map((row) => endCall(row.user_id, row.session_id, row.reason as EndReason)));
  for (const result of results) {
    if (result.status === "rejected") log.error("voice.sweep_failed", { error: result.reason });
  }
  return due.length;
}

/** The call a student can still go back to, if there is one. */
export async function getOpenCall(userId: string): Promise<CallState | null> {
  await sweepCalls(userId);
  const { data, error } = await createAdminClient()
    .from("voice_sessions")
    .select("*")
    .eq("user_id", userId)
    .in("status", ["reserved", "active", "paused"])
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data ? toCallState(data) : null;
}

export async function getCall(userId: string, sessionId: string): Promise<VoiceSessionRow | null> {
  await sweepCalls(userId);
  try {
    return await loadSession(sessionId, userId);
  } catch (error) {
    if (error instanceof ApiError) return null;
    throw error;
  }
}

// ---------------------------------------------------------------------------
// What the provider says
// ---------------------------------------------------------------------------

/** Null if the keys are gone. An old call must still be closable then. */
function configuredProvider(id: string): VoiceProvider | null {
  try {
    return voiceProvider(id);
  } catch {
    return null;
  }
}

/** Asks about the latest conversations of a call. Never waits long, and no answer is fine too. */
async function askProvider(session: VoiceSessionRow): Promise<ProviderCall[]> {
  const provider = configuredProvider(session.provider);
  if (!provider) return [];
  const timeout = new Promise<null>((resolve) => setTimeout(() => resolve(null), 2500));
  const calls = await Promise.all(
    session.provider_conversation_ids.slice(-8).map((id) => Promise.race([provider.getCall(id).catch(() => null), timeout])),
  );
  return calls.filter((call) => call !== null);
}

/**
 * The provider's own report after a conversation: real length and cost, the
 * full transcript, and proof that nobody is on the line any more.
 */
export async function recordProviderCall(conversationId: string, call: ProviderCall): Promise<boolean> {
  const { data: session, error } = await createAdminClient().rpc("voice_record_provider_call", {
    p_conversation_id: conversationId,
    p_seconds: call.seconds,
    p_cost_usd: call.costUsd ?? undefined,
  });
  if (error?.message === "not_found") return false;
  if (error) throw new Error(error.message);

  await completeTranscript(session, conversationId, call.turns);
  if (!isOpen(session.status)) {
    await saveUsage(session);
  } else if (session.status === "active" && session.provider_conversation_id === conversationId) {
    // The browser is gone without a word. Stop the clock; the student has ten minutes to come back.
    await beatCall(session.user_id, session.id, { event: "close", conversationId, turns: [] });
  }
  log.info("voice.provider_report", { sessionId: session.id, seconds: call.seconds, costUsd: call.costUsd });
  return true;
}

/** Fills in what the browser didn't manage to send. */
async function completeTranscript(session: VoiceSessionRow, conversationId: string, turns: ProviderCall["turns"]): Promise<void> {
  const first = session.provider_conversation_ids.indexOf(conversationId) * TURNS_PER_CONNECTION;
  const { count, error } = await createAdminClient()
    .from("transcripts")
    .select("id", { count: "exact", head: true })
    .eq("voice_session_id", session.id)
    .gte("seq", first)
    .lt("seq", first + TURNS_PER_CONNECTION);
  if (error) throw new Error(error.message);
  if (turns.length <= (count ?? 0)) return;
  // Longer than ours and numbered from the same start, so it covers every turn we have.
  await saveTurns(
    session.user_id,
    session.id,
    turns.slice(0, TURNS_PER_CONNECTION).map((turn, index) => ({ ...turn, seq: first + index })),
  );
}

/** The provider's own numbers as far as they are known, our estimate for the rest. */
async function saveUsage(session: VoiceSessionRow): Promise<void> {
  const seconds = Math.round(Math.max(Number(session.connected_seconds), session.provider_seconds ?? 0));
  const reported = Object.values(
    (session.provider_calls ?? {}) as Record<string, { seconds: number; cost_usd: number | null }>,
  ).filter((call) => call.cost_usd !== null);
  const unreported = Math.max(0, seconds - sum(reported.map((call) => call.seconds)));
  const { error } = await createAdminClient().rpc("usage_save_call", {
    p_user_id: session.user_id,
    p_session_id: session.id,
    p_provider: session.provider,
    p_seconds: seconds,
    p_cost_usd:
      sum(reported.map((call) => call.cost_usd ?? 0)) +
      (unreported / 60) * VOICE_PRICE_PER_MINUTE[session.provider as VoiceProviderId],
  });
  if (error) log.warn("usage.record_failed", { kind: "voice", error: new Error(error.message) });
}

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
