/**
 * The tables of supabase/migrations as arrays. Just enough of a database for
 * one student: defaults, a few unique keys, and what happens to dependants.
 */
export type Row = Record<string, unknown>;

export const ME = "5b0c7a52-6f0e-4d0a-9c1d-2f8f1f6f0001";
export const MY_EMAIL = "mia@lernbuddy.demo";

const uuid = () => crypto.randomUUID();
let serial = 1000;

let last = 0;
/** Never the same moment twice, so that everything has an order. */
export function now(): string {
  last = Math.max(Date.now(), last + 1);
  return new Date(last).toISOString();
}

const DEFAULTS: Record<string, () => Row> = {
  profiles: () => ({
    id: uuid(),
    display_name: null,
    school_level: null,
    learning_goal: null,
    ui_language: "de",
    tutor_language: "de",
    preferred_mode: "socratic",
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    knowledge_summary: "",
    consent_at: null,
    onboarded_at: null,
    human_checked_at: null,
    coach_snooze: {},
    created_at: now(),
  }),
  subjects: () => ({ id: uuid(), color: "blue", created_at: now() }),
  exams: () => ({ id: uuid(), subject_id: null, created_at: now() }),
  documents: () => ({
    id: uuid(),
    status: "uploaded",
    error_code: null,
    page_count: null,
    chunk_count: 0,
    read_pages: {},
    topic: null,
    summary: null,
    subject_id: null,
    processed_at: null,
    created_at: now(),
    updated_at: now(),
  }),
  document_chunks: () => ({ id: (serial += 1), heading: null, page_start: null, page_end: null }),
  chat_threads: () => ({
    id: uuid(),
    title: "",
    mode: "socratic",
    subject_id: null,
    document_ids: [],
    topic: null,
    noted_until: null,
    last_message_at: now(),
    created_at: now(),
    updated_at: now(),
  }),
  chat_messages: () => ({ id: uuid(), mode: "socratic", attachments: [], citations: [], created_at: now() }),
  quiz_answers: () => ({ id: (serial += 1), created_at: now() }),
  voice_sessions: () => ({
    id: uuid(),
    provider: "mock",
    resume_handle: null,
    usage: {},
    status: "reserved",
    credit_state: "reserved",
    mode: "socratic",
    language: "de",
    subject_id: null,
    topic: null,
    document_ids: [],
    limit_seconds: 3600,
    connected_seconds: 0,
    started_at: null,
    last_heartbeat_at: null,
    disconnected_at: null,
    ended_at: null,
    end_reason: null,
    reconnect_count: 0,
    provider_conversation_id: null,
    provider_conversation_ids: [],
    provider_calls: {},
    provider_seconds: null,
    created_at: now(),
  }),
  transcripts: () => ({ id: (serial += 1), created_at: now() }),
  credit_ledger: () => ({ id: (serial += 1), voice_session_id: null, idempotency_key: null, note: null, created_by: null, created_at: now() }),
  session_summaries: () => ({
    id: uuid(),
    status: "pending",
    title: null,
    summary: null,
    topics: [],
    next_step: null,
    progress: [],
    created_at: now(),
    updated_at: now(),
  }),
  study_notes: () => ({
    id: uuid(),
    subject_id: null,
    example: null,
    resolved: false,
    occurrences: 1,
    edited_at: null,
    summary_id: null,
    created_at: now(),
    updated_at: now(),
  }),
  topic_mastery: () => ({
    id: uuid(),
    subject_id: null,
    score: 0,
    previous_score: null,
    trend: "new",
    correct_count: 0,
    incorrect_count: 0,
    session_count: 0,
    last_practiced_at: now(),
    created_at: now(),
  }),
  flashcards: () => ({
    id: uuid(),
    subject_id: null,
    box: 1,
    due_at: now(),
    edited_at: null,
    summary_id: null,
    created_at: now(),
    updated_at: now(),
  }),
  flashcard_reviews: () => ({ id: (serial += 1), reviewed_at: now() }),
  study_plan_items: () => ({
    id: uuid(),
    subject_id: null,
    exam_id: null,
    planned_at: null,
    status: "planned",
    origin: "student",
    reason: null,
    created_at: now(),
    updated_at: now(),
  }),
  purchases: () => ({ id: uuid(), created_at: now() }),
  billing_customers: () => ({ created_at: now() }),
  withdrawals: () => ({ id: uuid(), created_at: now() }),
  usage_events: () => ({ id: (serial += 1), model: null, ref_id: null, input_tokens: 0, output_tokens: 0, voice_seconds: 0, audio_in_seconds: 0, audio_out_seconds: 0, est_cost_usd: 0, created_at: now() }),
  jobs: () => ({ id: (serial += 1), payload: {}, status: "queued", attempts: 0, max_attempts: 3, run_after: now(), created_at: now() }),
};

/** Two rows with the same key can't exist, like the unique constraints in the migrations. */
const UNIQUE: Record<string, ((row: Row) => string)[]> = {
  chat_messages: [(row) => String(row.id)],
  documents: [(row) => String(row.storage_path)],
  subjects: [(row) => `${row.user_id} ${String(row.name).trim().toLowerCase()}`],
  flashcards: [(row) => `${row.user_id} ${String(row.question).trim().toLowerCase()}`],
};

type Dependants = { table: string; column: string; effect: "delete" | "clear" }[];
const DEPENDANTS: Record<string, Dependants> = {
  subjects: [
    ...["exams", "documents", "chat_threads", "voice_sessions", "study_notes", "flashcards", "study_plan_items"].map(
      (table) => ({ table, column: "subject_id", effect: "clear" }) as const,
    ),
    { table: "topic_mastery", column: "subject_id", effect: "delete" },
  ],
  documents: [{ table: "document_chunks", column: "document_id", effect: "delete" }],
  chat_threads: [
    { table: "chat_messages", column: "thread_id", effect: "delete" },
    { table: "quiz_answers", column: "thread_id", effect: "delete" },
  ],
  exams: [{ table: "study_plan_items", column: "exam_id", effect: "clear" }],
  flashcards: [{ table: "flashcard_reviews", column: "flashcard_id", effect: "delete" }],
};

export const tables = new Map<string, Row[]>();
export const files = new Map<string, Blob>();

export function emptyDatabase() {
  tables.clear();
  files.clear();
  for (const name of Object.keys(DEFAULTS)) tables.set(name, []);
}
emptyDatabase();

export function rowsOf(table: string): Row[] {
  const rows = tables.get(table);
  if (!rows) throw new Error(`The demo has no table "${table}".`);
  return rows;
}

export class DatabaseError extends Error {
  constructor(
    message: string,
    readonly code = "P0001",
  ) {
    super(message);
  }
}

export function insert(table: string, values: Row): Row {
  const row = { ...DEFAULTS[table](), ...withoutUndefined(values) };
  assertUnique(table, row);
  rowsOf(table).push(row);
  return row;
}

export function update(table: string, row: Row, values: Row): Row {
  const next = { ...row, ...withoutUndefined(values) };
  assertUnique(table, next, row);
  Object.assign(row, next);
  if ("updated_at" in row) row.updated_at = now();
  return row;
}

export function remove(table: string, gone: Row[]) {
  const ids = new Set(gone.map((row) => row.id));
  tables.set(
    table,
    rowsOf(table).filter((row) => !gone.includes(row)),
  );
  for (const { table: other, column, effect } of DEPENDANTS[table] ?? []) {
    const affected = rowsOf(other).filter((row) => ids.has(row[column]));
    if (effect === "delete") remove(other, affected);
    else for (const row of affected) row[column] = null;
  }
}

function assertUnique(table: string, row: Row, self?: Row) {
  for (const key of UNIQUE[table] ?? []) {
    if (rowsOf(table).some((other) => other !== self && key(other) === key(row))) {
      throw new DatabaseError("duplicate key value violates unique constraint", "23505");
    }
  }
}

const withoutUndefined = (values: Row): Row => Object.fromEntries(Object.entries(values).filter(([, value]) => value !== undefined));
