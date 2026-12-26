import { beforeAll, beforeEach, describe, expect, it } from "vitest";

import { createTestDatabase, type TestDatabase, type VoiceSession } from "./database";

const START = Date.parse("2027-01-11T15:00:00Z");
/** Seconds after the start of the test, as a timestamp Postgres understands. */
const at = (seconds: number) => new Date(START + seconds * 1000).toISOString();
const MINUTE = 60;

let t: TestDatabase;
let student: string;

beforeAll(async () => {
  t = await createTestDatabase();
});

beforeEach(async () => {
  student = await t.createStudent();
});

async function one<T>(sql: string, params: unknown[]): Promise<T> {
  const { rows } = await t.asServer(() => t.db.query<T>(sql, params));
  return rows[0];
}

const grant = (amount: number, key: string = crypto.randomUUID()) =>
  one<{ balance: number }>("select credits_add($1, $2, 'grant', $3) as balance", [student, amount, key]);
const balance = async (user = student) => (await one<{ b: number }>("select credit_balance($1) as b", [user])).b;
const reserve = (seconds = 0, request: string = crypto.randomUUID(), limit = 3600) =>
  one<VoiceSession>("select * from voice_reserve_session($1, $2, 'mock', p_limit_seconds => $3, p_now => $4)", [
    student,
    request,
    limit,
    at(seconds),
  ]);
const beat = (id: string, seconds: number, connected = true) =>
  one<VoiceSession>("select * from voice_heartbeat($1, $2, $3, $4)", [id, student, connected, at(seconds)]);
const reconnect = (id: string, seconds: number, providerSeconds: number | null = null) =>
  one<VoiceSession>("select * from voice_prepare_reconnect($1, $2, $3, $4)", [id, student, at(seconds), providerSeconds]);
const attach = (id: string, conversation: string) =>
  one<VoiceSession>("select * from voice_attach_conversation($1, $2, $3)", [id, student, conversation]);
const end = (id: string, seconds: number, reason = "student_ended", providerSeconds: number | null = null) =>
  one<VoiceSession>("select * from voice_end_session($1, $2, $3, $4, $5)", [id, student, reason, providerSeconds, at(seconds)]);
const due = async (seconds: number) =>
  (
    await t.asServer(() =>
      t.db.query<{ session_id: string; reason: string }>("select * from voice_sessions_due($1, $2)", [at(seconds), student]),
    )
  ).rows;
const ledger = async (id: string) =>
  (
    await t.asServer(() =>
      t.db.query<{ reason: string; delta: number }>(
        "select reason, delta from credit_ledger where voice_session_id = $1 order by id",
        [id],
      ),
    )
  ).rows;

/** Heartbeats every 15 seconds, like the call screen sends them. Includes both ends. */
async function talk(id: string, from: number, to: number) {
  let session = await beat(id, from);
  for (let second = from + 15; second < to; second += 15) session = await beat(id, second);
  return to > from ? beat(id, to) : session;
}

describe("credits", () => {
  it("adds grants up to a balance", async () => {
    expect((await grant(3)).balance).toBe(3);
    expect((await grant(2)).balance).toBe(5);
  });

  it("books the same grant or purchase only once", async () => {
    const key = `grant:${crypto.randomUUID()}`;
    await grant(5, key);
    await grant(5, key);
    expect(await balance()).toBe(5);
  });

  it("lets a correction take credits back, but not into debt", async () => {
    await grant(5);
    await grant(-4);
    expect(await balance()).toBe(1);
    await expect(grant(-2)).rejects.toThrow("balance_below_zero");
  });

  it("can't be rewritten, not even by the server", async () => {
    await grant(1);
    await expect(t.asServer(() => t.db.query("update credit_ledger set delta = 100 where user_id = $1", [student]))).rejects.toThrow(
      "append-only",
    );
    await expect(t.asServer(() => t.db.query("delete from credit_ledger where user_id = $1", [student]))).rejects.toThrow(
      "append-only",
    );
  });

  it("disappears together with the account", async () => {
    await grant(2);
    const session = await reserve();
    await talk(session.id, 1, 300);
    await end(session.id, 301);
    await t.db.query("delete from auth.users where id = $1", [student]);
    const { rows } = await t.db.query("select 1 from credit_ledger where user_id = $1", [student]);
    expect(rows).toHaveLength(0);
  });
});

describe("starting a call", () => {
  it("reserves one credit", async () => {
    await grant(2);
    const session = await reserve();
    expect(session.status).toBe("reserved");
    expect(await balance()).toBe(1);
    expect(await ledger(session.id)).toEqual([{ reason: "reserve", delta: -1 }]);
  });

  it("needs a credit", async () => {
    await expect(reserve()).rejects.toThrow("insufficient_credits");
  });

  it("charges a double click once", async () => {
    await grant(2);
    const request = crypto.randomUUID();
    const [first, second] = [await reserve(0, request), await reserve(0, request)];
    expect(second.id).toBe(first.id);
    expect(await balance()).toBe(1);
  });

  it("allows one open call per student", async () => {
    await grant(2);
    await reserve();
    await expect(reserve(1)).rejects.toThrow("open_session");
    expect(await balance()).toBe(1);
  });

  it("is backed by a unique index, in case two servers race", async () => {
    await grant(2);
    await reserve();
    await expect(
      t.db.query("insert into voice_sessions (user_id, request_id, provider) values ($1, gen_random_uuid(), 'mock')", [student]),
    ).rejects.toThrow("voice_sessions_one_open_per_user");
  });

  it("gives the credit back if the call never connects", async () => {
    await grant(1);
    const session = await reserve();
    expect(await due(MINUTE)).toEqual([]);
    expect(await due(3 * MINUTE)).toMatchObject([{ session_id: session.id, reason: "never_connected" }]);
    const closed = await end(session.id, 3 * MINUTE, "never_connected");
    expect(closed).toMatchObject({ status: "failed", end_reason: "never_connected", credit_state: "refunded" });
    expect(await balance()).toBe(1);
  });

  it("gives the credit back if the provider fails right away", async () => {
    await grant(1);
    const session = await reserve();
    expect(await end(session.id, 2, "provider_error")).toMatchObject({ status: "failed", credit_state: "refunded" });
    expect(await balance()).toBe(1);
  });
});

describe("ending a call", () => {
  it("uses the credit at a normal end", async () => {
    await grant(1);
    const session = await reserve();
    await talk(session.id, 2, 20 * MINUTE);
    const closed = await end(session.id, 20 * MINUTE + 5);
    expect(closed).toMatchObject({ status: "ended", end_reason: "student_ended", credit_state: "consumed" });
    expect(Number(closed.connected_seconds)).toBeCloseTo(20 * MINUTE + 3, 1);
    expect(await ledger(session.id)).toEqual([
      { reason: "reserve", delta: -1 },
      { reason: "consume", delta: 0 },
    ]);
    expect(await balance()).toBe(0);
  });

  it("uses the credit when the student hangs up after one minute", async () => {
    await grant(1);
    const session = await reserve();
    await talk(session.id, 0, MINUTE);
    expect(await end(session.id, MINUTE)).toMatchObject({ credit_state: "consumed" });
    expect(await balance()).toBe(0);
  });

  it.each([
    [2 * MINUTE + 59, "refunded", 1],
    [3 * MINUTE, "consumed", 0],
  ])("after a connection failure at %i seconds the credit is %s", async (seconds, state, left) => {
    await grant(1);
    const session = await reserve();
    await talk(session.id, 0, seconds);
    expect(await end(session.id, seconds, "connection_failure")).toMatchObject({ status: "failed", credit_state: state });
    expect(await balance()).toBe(left);
  });

  it("settles only once, however often it is asked", async () => {
    await grant(1);
    const session = await reserve();
    await talk(session.id, 0, MINUTE);
    await end(session.id, MINUTE, "connection_failure");
    const again = await end(session.id, MINUTE + 1, "student_ended");
    expect(again.credit_state).toBe("refunded");
    expect(await ledger(session.id)).toHaveLength(2);
    expect(await balance()).toBe(1);
  });

  it("doesn't refund a short call the provider saw as a long one", async () => {
    await grant(1);
    const session = await reserve();
    await beat(session.id, 0);
    await beat(session.id, 20, false);
    expect(await end(session.id, 25 * MINUTE, "grace_expired", 1400)).toMatchObject({
      credit_state: "consumed",
      provider_seconds: 1400,
    });
    expect(await balance()).toBe(0);
  });
});

describe("losing the connection", () => {
  it("stops the clock and continues the same session without a new credit", async () => {
    await grant(1);
    const session = await reserve();
    await talk(session.id, 0, 10 * MINUTE);
    const paused = await beat(session.id, 10 * MINUTE + 5, false);
    expect(paused.status).toBe("paused");
    expect(Number(paused.connected_seconds)).toBeCloseTo(10 * MINUTE + 5, 1);

    await reconnect(session.id, 18 * MINUTE);
    const resumed = await beat(session.id, 18 * MINUTE + 3);
    expect(resumed).toMatchObject({ id: session.id, status: "active", reconnect_count: 1 });
    expect(Number(resumed.connected_seconds)).toBeCloseTo(10 * MINUTE + 5, 1);

    const later = await talk(session.id, 18 * MINUTE + 3, 20 * MINUTE + 3);
    expect(Number(later.connected_seconds)).toBeCloseTo(12 * MINUTE + 5, 1);
    expect(await balance()).toBe(0);
    expect(await ledger(session.id)).toHaveLength(1);
  });

  it("treats a closed laptop like a lost connection", async () => {
    await grant(1);
    const session = await reserve();
    await talk(session.id, 0, 5 * MINUTE);
    // No goodbye, no heartbeats. The time after the last one is not billed.
    const resumed = await reconnect(session.id, 9 * MINUTE);
    expect(resumed.status).toBe("paused");
    expect(Number(resumed.connected_seconds)).toBeCloseTo(5 * MINUTE, 1);
  });

  it("ends after ten minutes without coming back", async () => {
    await grant(1);
    const session = await reserve();
    await talk(session.id, 0, 5 * MINUTE);
    await beat(session.id, 5 * MINUTE, false);
    expect(await due(14 * MINUTE)).toEqual([]);
    expect(await due(15 * MINUTE + 1)).toMatchObject([{ session_id: session.id, reason: "grace_expired" }]);
    await expect(reconnect(session.id, 15 * MINUTE + 1)).rejects.toThrow("grace_expired");
    expect((await beat(session.id, 15 * MINUTE + 1)).status).toBe("paused");
    expect(await end(session.id, 15 * MINUTE + 1, "grace_expired")).toMatchObject({ status: "expired", credit_state: "consumed" });
    expect(await balance()).toBe(0);
  });

  it("refunds if that happened in the first three minutes", async () => {
    await grant(1);
    const session = await reserve();
    await talk(session.id, 0, MINUTE);
    await beat(session.id, MINUTE + 5, false);
    expect(await end(session.id, 12 * MINUTE, "grace_expired")).toMatchObject({ status: "expired", credit_state: "refunded" });
    expect(await balance()).toBe(1);
  });

  it("refunds if the student gives up instead of reconnecting", async () => {
    await grant(1);
    const session = await reserve();
    await talk(session.id, 0, MINUTE);
    await beat(session.id, MINUTE + 5, false);
    expect(await end(session.id, 2 * MINUTE, "student_ended")).toMatchObject({ credit_state: "refunded" });
  });

  it("lets only the newest connection report", async () => {
    await grant(1);
    const session = await reserve();
    const say = (conversation: string, seconds: number, connected = true) =>
      one<VoiceSession>("select * from voice_heartbeat($1, $2, $3, $4, $5)", [session.id, student, connected, at(seconds), conversation]);
    await attach(session.id, "conv_1");
    await say("conv_1", 0);
    // The student continues on another device.
    await reconnect(session.id, 30);
    await attach(session.id, "conv_2");
    expect((await say("conv_2", 33)).status).toBe("active");
    // The old tab closes a moment later and must not pause the new connection.
    await expect(say("conv_1", 40, false)).rejects.toThrow("superseded");
    expect((await say("conv_2", 48)).status).toBe("active");
  });

  it("believes the provider if a browser under-reports", async () => {
    await grant(1);
    const session = await reserve();
    await attach(session.id, "conv_1");
    await beat(session.id, 0);
    await beat(session.id, 15, false); // "gone", but the call went on for 50 minutes
    const resumed = await reconnect(session.id, 9 * MINUTE, 50 * MINUTE);
    expect(Number(resumed.connected_seconds)).toBe(50 * MINUTE);
    await attach(session.id, "conv_2");
    await beat(session.id, 9 * MINUTE + 5);
    await beat(session.id, 9 * MINUTE + 20, false);
    await expect(reconnect(session.id, 10 * MINUTE, 60 * MINUTE + 200)).rejects.toThrow("time_used_up");
  });

  it("doesn't charge the seconds a provider needs to notice a drop", async () => {
    await grant(1);
    const session = await reserve();
    await attach(session.id, "conv_1");
    await talk(session.id, 0, 5 * MINUTE);
    await beat(session.id, 5 * MINUTE, false);
    const resumed = await reconnect(session.id, 6 * MINUTE, 5 * MINUTE + 30);
    expect(Number(resumed.connected_seconds)).toBeCloseTo(5 * MINUTE, 1);
  });

  it("counts call time even if heartbeats got lost on the way", async () => {
    await grant(1);
    const session = await reserve();
    await beat(session.id, 0);
    const session2 = await beat(session.id, 5 * MINUTE);
    expect(Number(session2.connected_seconds)).toBeCloseTo(5 * MINUTE, 1);
  });

  it("can't be stretched over a whole day with pauses", async () => {
    await grant(1);
    const session = await reserve();
    let clock = 0;
    await beat(session.id, clock);
    while (clock < 3 * 60 * MINUTE) {
      await beat(session.id, clock + 10, false);
      clock += 9 * MINUTE;
      if (clock > 3 * 60 * MINUTE) break;
      await reconnect(session.id, clock);
      await beat(session.id, clock);
    }
    await expect(reconnect(session.id, 3 * 60 * MINUTE + 1)).rejects.toThrow("grace_expired");
  });
});

describe("what the provider bills", () => {
  const report = (conversation: string, seconds: number, cost: number | null) =>
    one<VoiceSession>("select * from voice_record_provider_call($1, $2, $3)", [conversation, seconds, cost]);

  it("adds up over all connections of a call, each counted once", async () => {
    await grant(1);
    const session = await reserve();
    await attach(session.id, "conv_a");
    await attach(session.id, "conv_b");
    await report("conv_a", 600, 0.9);
    await report("conv_a", 600, 0.9); // delivered twice
    expect((await report("conv_b", 120, 0.2)).provider_seconds).toBe(720);
    await expect(report("conv_unknown", 5, null)).rejects.toThrow("not_found");
  });

  it("keeps one cost row per call", async () => {
    const session = crypto.randomUUID();
    const save = (seconds: number, cost: number) =>
      one("select usage_save_call($1, $2, 'mock', $3, $4)", [student, session, seconds, cost]);
    await save(600, 0.8);
    await save(620, 0.95);
    const rows = await t.asServer(() =>
      t.db.query<{ voice_seconds: number; est_cost_usd: string }>("select voice_seconds, est_cost_usd from usage_events where ref_id = $1", [session]),
    );
    expect(rows.rows).toEqual([{ voice_seconds: 620, est_cost_usd: "0.950000" }]);
  });

  it("takes the browser's report about its own call only, and never as call time", async () => {
    await grant(1);
    const session = await reserve();
    await attach(session.id, "gemini_a");
    await beat(session.id, 0);
    const tell = (user: string, conversation: string, handle: string | null, usage: object | null) =>
      one("select voice_report_connection($1, $2, $3, $4, $5)", [session.id, user, conversation, handle, usage]);
    const state = () => one<{ resume_handle: string | null; usage: object; connected_seconds: string }>("select * from voice_sessions where id = $1", [session.id]);

    await tell(student, "gemini_a", "memory-1", { audio_in: 5, audio_out: 9, cost_usd: 0.01 });
    await tell(student, "gemini_a", null, { audio_in: 60, audio_out: 90, cost_usd: 0.1 });
    await tell(await t.createStudent(), "gemini_a", "stolen", { audio_in: 0, audio_out: 0, cost_usd: 0 });
    await tell(student, "gemini_unknown", "made-up", { audio_in: 0, audio_out: 0, cost_usd: 0 });
    expect(await state()).toMatchObject({ resume_handle: "memory-1", usage: { gemini_a: { audio_in: 60, audio_out: 90, cost_usd: 0.1 } } });
    expect(Number((await state()).connected_seconds)).toBe(0);

    await attach(session.id, "gemini_b");
    await tell(student, "gemini_a", "too-late", { audio_in: 61, audio_out: 90, cost_usd: 0.11 });
    await tell(student, "gemini_b", "memory-2", { audio_in: 1, audio_out: 2, cost_usd: 0.02 });
    expect(await state()).toMatchObject({ resume_handle: "memory-2", usage: { gemini_a: { cost_usd: 0.11 }, gemini_b: { cost_usd: 0.02 } } });

    await expect(t.asStudent(student, () => t.db.query("select voice_report_connection($1, $2, 'gemini_b', 'x', null)", [session.id, student]))).rejects.toThrow(/permission denied/);
  });
});

describe("the 60-minute limit", () => {
  it("closes the call at 60:00 connected minutes and uses the credit", async () => {
    await grant(1);
    const session = await reserve();
    const before = await talk(session.id, 0, 60 * MINUTE - 15);
    expect(before.status).toBe("active");
    const last = await beat(session.id, 60 * MINUTE);
    expect(last).toMatchObject({ status: "ended", end_reason: "time_limit", credit_state: "consumed" });
    expect(Number(last.connected_seconds)).toBe(3600);
    expect(await balance()).toBe(0);
  });

  it("counts only connected minutes towards it", async () => {
    await grant(1);
    const session = await reserve();
    await talk(session.id, 0, 30 * MINUTE);
    await beat(session.id, 30 * MINUTE, false);
    await reconnect(session.id, 39 * MINUTE);
    const session2 = await talk(session.id, 39 * MINUTE, 68 * MINUTE);
    expect(session2.status).toBe("active");
    expect((await beat(session.id, 69 * MINUTE)).status).toBe("ended");
  });

  it("accepts nothing afterwards", async () => {
    await grant(2);
    const session = await reserve(0, crypto.randomUUID(), 60);
    await talk(session.id, 0, 60);
    const refused = await beat(session.id, 75);
    expect(refused.status).toBe("ended");
    expect(Number(refused.connected_seconds)).toBe(60);
    await expect(reconnect(session.id, 80)).rejects.toThrow("session_closed");
    await expect(
      t.asServer(() => t.db.query("select voice_attach_conversation($1, $2, 'conv_x')", [session.id, student])),
    ).rejects.toThrow("session_closed");
    // The next call is a new credit.
    await reserve(90);
    expect(await balance()).toBe(0);
  });
});

describe("what a student can do from the browser", () => {
  it("sees only their own balance and calls", async () => {
    await grant(4);
    await reserve();
    const other = await t.createStudent();
    const visible = await t.asStudent(other, async () => ({
      balance: (await t.db.query<{ b: number }>("select credit_balance($1) as b", [student])).rows[0].b,
      sessions: (await t.db.query("select id from voice_sessions")).rows.length,
      ledger: (await t.db.query("select id from credit_ledger")).rows.length,
    }));
    expect(visible).toEqual({ balance: 0, sessions: 0, ledger: 0 });
    expect(await t.asStudent(student, async () => (await t.db.query("select id from credit_ledger")).rows.length)).toBe(2);
  });

  it.each([
    ["insert into credit_ledger (user_id, delta, reason, idempotency_key) values ($1, 99, 'grant', 'x')"],
    ["update voice_sessions set connected_seconds = 0 where user_id = $1"],
    ["select credits_add($1, 99, 'grant', 'free')"],
    ["select voice_reserve_session($1, gen_random_uuid(), 'mock')"],
    ["select voice_end_session(gen_random_uuid(), $1, 'provider_error')"],
    ["update profiles set knowledge_summary = 'x' where id = $1"],
    ["select * from jobs where user_id = $1"],
    ["select * from usage_events where user_id = $1"],
  ])("can't run: %s", async (sql) => {
    await grant(1);
    await expect(t.asStudent(student, () => t.db.query(sql, [student]))).rejects.toThrow("permission denied");
  });

  it("gets nothing at all without signing in", async () => {
    for (const table of ["profiles", "credit_ledger", "voice_sessions", "documents", "chat_messages", "study_notes"]) {
      await expect(t.asVisitor(() => t.db.query(`select * from ${table}`))).rejects.toThrow("permission denied");
    }
  });
});
