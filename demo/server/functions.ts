import { DatabaseError, insert, ME, now, type Row, rowsOf, update } from "./db";

/**
 * The SQL functions of supabase/migrations, retold for one student in one
 * browser: the same rules, without locks and without a second server.
 */
type Args = Record<string, unknown>;

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const DAY = 24 * 60 * MINUTE;
const RULES = { stale: 45 * SECOND, grace: 10 * MINUTE, connect: 2 * MINUTE, refundBelow: 180, maxAge: 180 * MINUTE };
const OPEN = ["reserved", "active", "paused"];

const time = (value: unknown) => Date.parse(String(value));
const later = (ms: number) => new Date(Date.now() + ms).toISOString();
const find = (table: string, matches: (row: Row) => boolean) => rowsOf(table).find(matches);
const isOpen = (session: Row) => OPEN.includes(String(session.status));

function balance(userId: unknown): number {
  return rowsOf("credit_ledger")
    .filter((row) => row.user_id === userId)
    .reduce((sum, row) => sum + Number(row.delta), 0);
}

function sessionOf(args: Args): Row {
  const session = find("voice_sessions", (row) => row.id === args.p_session_id && row.user_id === args.p_user_id);
  if (!session) throw new DatabaseError("not_found", "P0002");
  return session;
}

function endSession(session: Row, reason: string, providerSeconds: number | null = null): Row {
  if (!isOpen(session)) return session;
  let connected = Number(session.connected_seconds);
  let disconnectedAt = session.disconnected_at;
  if (session.status === "active") {
    const elapsed = Date.now() - time(session.last_heartbeat_at);
    if (elapsed <= RULES.stale) connected = Math.min(connected + elapsed / SECOND, Number(session.limit_seconds));
    else disconnectedAt = session.last_heartbeat_at;
  }
  const technical =
    ["connection_failure", "provider_error", "grace_expired", "never_connected"].includes(reason) || session.status === "paused" || disconnectedAt !== null;
  const refund = Math.max(connected, providerSeconds ?? 0) < RULES.refundBelow && (session.started_at === null || technical);
  const endReason = session.started_at === null && reason !== "provider_error" ? "never_connected" : reason;
  update("voice_sessions", session, {
    status: ["never_connected", "connection_failure", "provider_error"].includes(endReason) ? "failed" : endReason === "grace_expired" ? "expired" : "ended",
    end_reason: endReason,
    connected_seconds: connected,
    disconnected_at: disconnectedAt,
    ended_at: now(),
    credit_state: refund ? "refunded" : "consumed",
  });
  insert("credit_ledger", { user_id: session.user_id, delta: refund ? 1 : 0, reason: refund ? "refund" : "consume", voice_session_id: session.id });
  return session;
}

export const functions: Record<string, (args: Args) => unknown> = {
  // Visitors may try everything as often as they like.
  rate_limit_take: () => 0,

  credit_balance: ({ p_user_id }) => balance(p_user_id),

  credits_add({ p_user_id, p_amount, p_reason, p_idempotency_key, p_note, p_created_by }) {
    if (!find("credit_ledger", (row) => row.idempotency_key === p_idempotency_key)) {
      if (balance(p_user_id) + Number(p_amount) < 0) throw new DatabaseError("balance_below_zero");
      insert("credit_ledger", {
        user_id: p_user_id,
        delta: p_amount,
        reason: p_reason,
        idempotency_key: p_idempotency_key,
        note: p_note,
        created_by: p_created_by,
      });
    }
    return balance(p_user_id);
  },

  // --- Calls ---------------------------------------------------------------

  voice_reserve_session(args) {
    const { p_user_id: user_id, p_request_id: request_id } = args;
    const same = find("voice_sessions", (row) => row.user_id === user_id && row.request_id === request_id);
    if (same) return same;
    if (find("voice_sessions", (row) => row.user_id === user_id && isOpen(row))) throw new DatabaseError("open_session");
    if (balance(user_id) < 1) throw new DatabaseError("insufficient_credits");
    const session = insert("voice_sessions", {
      user_id,
      request_id,
      provider: args.p_provider,
      mode: args.p_mode,
      language: args.p_language,
      subject_id: args.p_subject_id,
      topic: args.p_topic,
      document_ids: args.p_document_ids,
      limit_seconds: args.p_limit_seconds,
    });
    insert("credit_ledger", { user_id, delta: -1, reason: "reserve", voice_session_id: session.id });
    return session;
  },

  voice_attach_conversation(args) {
    const session = sessionOf(args);
    if (!isOpen(session)) throw new DatabaseError("session_closed");
    return update("voice_sessions", session, {
      provider_conversation_id: args.p_conversation_id,
      provider_conversation_ids: [...(session.provider_conversation_ids as string[]), args.p_conversation_id],
    });
  },

  voice_heartbeat(args) {
    const session = sessionOf(args);
    if (!isOpen(session)) return session;
    if (args.p_conversation_id && args.p_conversation_id !== session.provider_conversation_id) throw new DatabaseError("superseded");
    if (session.status === "paused" && Date.now() > time(session.disconnected_at) + RULES.grace) return session;

    const elapsed = session.last_heartbeat_at ? Math.max(0, Date.now() - time(session.last_heartbeat_at)) : 0;
    const limit = Number(session.limit_seconds);
    const connected = (ms: number) => Math.min(limit, Number(session.connected_seconds) + ms / SECOND);
    if (args.p_connected) {
      update("voice_sessions", session, {
        connected_seconds: session.status === "active" ? connected(elapsed) : session.connected_seconds,
        status: "active",
        started_at: session.started_at ?? now(),
        disconnected_at: null,
        last_heartbeat_at: now(),
      });
    } else if (session.status === "active") {
      update("voice_sessions", session, {
        connected_seconds: connected(Math.min(elapsed, RULES.stale)),
        status: "paused",
        disconnected_at: now(),
        last_heartbeat_at: now(),
      });
    }
    return Number(session.connected_seconds) >= limit ? endSession(session, "time_limit") : session;
  },

  voice_prepare_reconnect(args) {
    const session = sessionOf(args);
    if (!isOpen(session)) throw new DatabaseError("session_closed");
    if (session.status === "active") {
      const elapsed = Date.now() - time(session.last_heartbeat_at);
      const alive = elapsed <= RULES.stale;
      update("voice_sessions", session, {
        status: "paused",
        connected_seconds: Number(session.connected_seconds) + (alive ? elapsed / SECOND : 0),
        disconnected_at: alive ? now() : session.last_heartbeat_at,
      });
    }
    if (session.status === "paused" && Date.now() > time(session.disconnected_at) + RULES.grace) throw new DatabaseError("grace_expired");
    if (session.started_at && Date.now() > time(session.started_at) + RULES.maxAge) throw new DatabaseError("grace_expired");
    if (Number(session.connected_seconds) >= Number(session.limit_seconds)) throw new DatabaseError("time_used_up");
    return update("voice_sessions", session, { reconnect_count: Number(session.reconnect_count) + 1 });
  },

  voice_end_session: (args) => endSession(sessionOf(args), String(args.p_reason), (args.p_provider_seconds as number | undefined) ?? null),

  voice_sessions_due: ({ p_user_id }) =>
    rowsOf("voice_sessions")
      .filter((row) => {
        if (!isOpen(row) || (p_user_id && row.user_id !== p_user_id)) return false;
        if (row.status === "reserved") return Date.now() > time(row.created_at) + RULES.connect;
        if (row.status === "paused") return Date.now() > time(row.disconnected_at) + RULES.grace;
        return Date.now() > time(row.last_heartbeat_at) + RULES.stale + RULES.grace;
      })
      .map((row) => ({ session_id: row.id, user_id: row.user_id, reason: row.status === "reserved" ? "never_connected" : "grace_expired" })),

  usage_save_call({ p_user_id, p_session_id, p_provider, p_seconds, p_cost_usd }) {
    const values = { voice_seconds: p_seconds, est_cost_usd: p_cost_usd };
    const existing = find("usage_events", (row) => row.kind === "voice" && row.ref_id === p_session_id);
    if (existing) update("usage_events", existing, values);
    else insert("usage_events", { user_id: p_user_id, kind: "voice", provider: p_provider, ref_id: p_session_id, ...values });
    return null;
  },

  // --- Admin ---------------------------------------------------------------

  usage_report({ p_since }) {
    const groups = new Map<string, Row>();
    for (const row of rowsOf("usage_events")) {
      if (String(row.created_at) < String(p_since)) continue;
      const key = [row.kind, row.provider, row.model].join();
      const group = groups.get(key) ?? {
        ...{ kind: row.kind, provider: row.provider, model: row.model },
        ...{ events: 0, input_tokens: 0, output_tokens: 0, voice_seconds: 0, audio_in_seconds: 0, audio_out_seconds: 0, est_cost_usd: 0 },
      };
      groups.set(key, group);
      group.events = Number(group.events) + 1;
      for (const sum of ["input_tokens", "output_tokens", "voice_seconds", "audio_in_seconds", "audio_out_seconds", "est_cost_usd"]) group[sum] = Number(group[sum]) + Number(row[sum]);
    }
    return [...groups.values()].sort((a, b) => Number(b.est_cost_usd) - Number(a.est_cost_usd));
  },

  admin_find_students: ({ p_email }) =>
    rowsOf("profiles")
      .filter((row) => String(row.email).includes(String(p_email).trim().toLowerCase()))
      .map((row) => ({ id: row.id, email: row.email, display_name: row.display_name, balance: balance(row.id), created_at: row.created_at })),

  // --- Material ------------------------------------------------------------

  search_document_chunks({ p_query, p_document_ids, p_subject_id, p_limit }) {
    const words = stems(String(p_query));
    const chosen = (p_document_ids as string[] | undefined) ?? [];
    return rowsOf("document_chunks")
      .flatMap((chunk) => {
        const document = find("documents", (row) => row.id === chunk.document_id);
        if (document?.status !== "ready") return [];
        if (chosen.length > 0 ? !chosen.includes(String(document.id)) : p_subject_id && document.subject_id !== p_subject_id) return [];
        const text = stems(`${chunk.heading ?? ""} ${chunk.content}`);
        const score = words.filter((word) => text.includes(word)).length;
        return score > 0 ? [{ ...chunk, chunk_id: chunk.id, document_name: document.name, similarity: null, score }] : [];
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, Number(p_limit ?? 6));
  },

  // --- Notes ---------------------------------------------------------------

  review_flashcard({ p_flashcard_id, p_knew_it }) {
    const card = find("flashcards", (row) => row.id === p_flashcard_id && row.user_id === ME);
    if (!card) throw new DatabaseError("not_found", "P0002");
    const box = p_knew_it ? Math.min(Number(card.box) + 1, 5) : 1;
    insert("flashcard_reviews", { user_id: ME, flashcard_id: card.id, knew_it: p_knew_it });
    return update("flashcards", card, { box, due_at: later([1, 3, 7, 14, 30][box - 1] * DAY) });
  },

  open_session_summary({ p_user_id: user_id, p_kind: kind, p_source_id: source_id }) {
    const recent = rowsOf("session_summaries").findLast(
      (row) => row.source_id === source_id && (kind === "voice" || row.status === "pending" || Date.now() - time(row.updated_at) < 120 * MINUTE),
    );
    if (!recent) return insert("session_summaries", { user_id, kind, source_id });
    return kind === "chat" && recent.status !== "pending" ? update("session_summaries", recent, { status: "pending" }) : recent;
  },

  // Every session of the demo is over with "Done", by leaving, or by hanging up.
  sessions_to_note: () => [],

  commit_session_notes({ p_user_id: user_id, p_summary_id, p_changes }) {
    const summary = find("session_summaries", (row) => row.id === p_summary_id);
    if (!summary) throw new DatabaseError("not_found", "P0002");
    if (summary.status === "ready") return false;
    const changes = p_changes as Record<"notes_insert" | "notes_update" | "mastery" | "flashcards", Row[] | undefined> & { summary: Row; noted_until?: string };

    for (const note of changes.notes_insert ?? []) insert("study_notes", { ...note, user_id, summary_id: summary.id });
    for (const change of changes.notes_update ?? []) {
      const note = find("study_notes", (row) => row.id === change.id);
      if (!note) continue;
      update("study_notes", note, {
        content: note.edited_at ? note.content : (change.content ?? note.content),
        example: note.edited_at ? note.example : (change.example ?? note.example),
        occurrences: change.occurrences ?? note.occurrences,
        resolved: change.resolved ?? note.resolved,
        summary_id: summary.id,
      });
    }
    for (const topic of changes.mastery ?? []) {
      const known = find("topic_mastery", (row) => row.subject_id === (topic.subject_id ?? null) && String(row.topic).toLowerCase() === String(topic.topic).toLowerCase());
      if (known) update("topic_mastery", known, { ...topic, topic: known.topic, last_practiced_at: now() });
      else insert("topic_mastery", { ...topic, user_id });
    }
    for (const card of changes.flashcards ?? []) {
      const known = find("flashcards", (row) => String(row.question).toLowerCase() === String(card.question).toLowerCase());
      if (!known) insert("flashcards", { ...card, user_id, summary_id: summary.id });
    }
    update("session_summaries", summary, { status: "ready", ...changes.summary });
    if (summary.kind === "chat") {
      const thread = find("chat_threads", (row) => row.id === summary.source_id);
      if (thread) update("chat_threads", thread, { noted_until: changes.noted_until });
    }
    return true;
  },

  // --- Background work -----------------------------------------------------

  jobs_enqueue({ p_kind: kind, p_user_id: user_id, p_ref_id: ref_id }) {
    const waiting = find("jobs", (row) => row.kind === kind && row.ref_id === ref_id && ["queued", "running"].includes(String(row.status)));
    return (waiting ?? insert("jobs", { kind, user_id, ref_id })).id;
  },
  jobs_claim: ({ p_job_id }) =>
    rowsOf("jobs")
      .filter((row) => row.status === "queued" && String(row.run_after) <= now() && (!p_job_id || row.id === p_job_id))
      .map((row) => update("jobs", row, { status: "running", attempts: Number(row.attempts) + 1 })),
  jobs_finish({ p_job_id, p_error, p_retry }) {
    const job = find("jobs", (row) => row.id === p_job_id);
    const attempts = Number(job?.attempts);
    const status = p_error === undefined ? "done" : p_retry && attempts < Number(job?.max_attempts) ? "queued" : "failed";
    // The real app waits minutes. Nobody keeps a demo open that long.
    if (job) update("jobs", job, { status, run_after: new Date(Date.now() + attempts * 15_000).toISOString() });
    return status;
  },
};

/** The beginnings of the longer words: enough to find "Gleichungen" with "Gleichung". */
function stems(text: string): string[] {
  const words = text.toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) ?? [];
  return [...new Set(words.map((word) => word.slice(0, 7)))];
}
