import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Answer, BeatInput, CallApi } from "@/lib/voice/client/api";
import { CallController } from "@/lib/voice/client/controller";
import type { TransportEvents, VoiceTransport } from "@/lib/voice/client/transport";
import type { CallState, EndReason, VoiceConnection } from "@/lib/voice/types";

const SESSION = "11111111-1111-4111-8111-111111111111";

/** Plays our server: counts connected time like the SQL functions do. */
class FakeServer implements CallApi {
  status: CallState["status"] = "reserved";
  remaining = 3600;
  mode: CallState["mode"] = "socratic";
  endReason: EndReason | null = null;
  conversation = "conv_0";
  offline = false;
  beats: BeatInput[] = [];
  ends: EndReason[] = [];
  left: BeatInput[] = [];
  stored = new Map<number, string>();
  nextReconnect: Answer<object> | null = null;
  private last = 0;
  private connections = 0;

  state(): CallState {
    return {
      id: SESSION,
      status: this.status,
      mode: this.mode,
      language: "de",
      remainingSeconds: Math.ceil(this.remaining),
      resumeSeconds: this.status === "paused" ? 600 : null,
      endReason: this.endReason,
      refunded: false,
    };
  }
  connection(): VoiceConnection {
    return {
      provider: "mock",
      conversationId: this.conversation,
      token: "t",
      language: "de",
      variables: {},
      firstSeq: this.connections * 10_000,
    };
  }
  private store(turns: BeatInput["turns"]) {
    for (const turn of turns) this.stored.set(turn.seq, turn.text);
  }
  async beat(input: BeatInput): Promise<Answer<{ state: CallState }>> {
    if (this.offline) return { ok: false, error: "network" };
    this.beats.push(input);
    this.store(input.turns);
    if (input.conversationId !== this.conversation) return { ok: false, error: "superseded" };
    if (["ended", "expired", "failed"].includes(this.status)) return { ok: true, state: this.state() };
    if (this.status === "active") this.remaining -= (performance.now() - this.last) / 1000;
    this.last = performance.now();
    this.status = input.event === "close" ? "paused" : "active";
    if (this.remaining <= 0) Object.assign(this, { status: "ended", endReason: "time_limit", remaining: 0 });
    return { ok: true, state: this.state() };
  }
  async reconnect(turns: BeatInput["turns"]): Promise<Answer<{ state: CallState; connection: VoiceConnection }>> {
    if (this.offline) return { ok: false, error: "network" };
    const planned = this.nextReconnect;
    this.nextReconnect = null;
    if (planned && !planned.ok) return planned;
    this.store(turns);
    this.connections += 1;
    this.conversation = `conv_${this.connections}`;
    return { ok: true, state: this.state(), connection: this.connection() };
  }
  async end(reason: EndReason, turns: BeatInput["turns"]): Promise<Answer<{ state: CallState }>> {
    if (this.offline) return { ok: false, error: "network" };
    this.ends.push(reason);
    this.store(turns);
    if (!["ended", "expired", "failed"].includes(this.status)) Object.assign(this, { status: "ended", endReason: reason });
    return { ok: true, state: this.state() };
  }
  async renew(): Promise<Answer<{ token: string }>> {
    return this.offline ? { ok: false, error: "network" } : { ok: true, token: "next" };
  }
  async setMode(mode: CallState["mode"]): Promise<Answer<object>> {
    this.mode = mode;
    return { ok: true };
  }
  leave(input: BeatInput) {
    this.left.push(input);
  }
}

/** Plays the tutor's end of the line. */
class FakeTransport implements VoiceTransport {
  told: string[] = [];
  asked: string[] = [];
  inform = (text: string) => void this.told.push(text);
  prompt = (text: string) => void this.asked.push(text);
  levels = () => ({ student: 0, tutor: 0 });
}

let server: FakeServer;
let online: boolean;

beforeEach(() => {
  vi.useFakeTimers();
  server = new FakeServer();
  online = true;
});
afterEach(() => vi.useRealTimers());

const seconds = (count: number) => vi.advanceTimersByTimeAsync(count * 1000);

function dial(remaining = 3600) {
  server.remaining = remaining;
  const call = new CallController({
    state: server.state(),
    connection: server.connection(),
    turns: [],
    api: server,
    isOnline: () => online,
  });
  call.start();
  return call;
}

function pickUp(call: CallController): { line: FakeTransport; events: TransportEvents } {
  const { connection } = call.getSnapshot();
  if (!connection) throw new Error("no connection to pick up");
  const events = call.eventsFor(connection);
  const line = new FakeTransport();
  events.onOpen(line);
  return { line, events };
}

describe("a call", () => {
  it("counts down only once it is connected, and reports every 15 seconds", async () => {
    const call = dial();
    await seconds(5);
    expect(call.getSnapshot()).toMatchObject({ phase: "connecting", remainingSeconds: 3600 });
    pickUp(call);
    await seconds(61);
    expect(call.getSnapshot()).toMatchObject({ phase: "live", remainingSeconds: 3539 });
    expect(server.beats.map((beat) => beat.event)).toEqual(["open", "beat", "beat", "beat", "beat"]);
  });

  it("sends every turn once, in order, and leaves out messages from the app", async () => {
    const call = dial();
    const { events } = pickUp(call);
    events.onTurn("tutor", "Hallo Mia!");
    events.onTurn("student", "[System] 5 minutes are left.");
    events.onTurn("student", " Was ist minus mal minus? ");
    await seconds(16);
    expect([...server.stored]).toEqual([
      [0, "Hallo Mia!"],
      [1, "Was ist minus mal minus?"],
    ]);
    events.onTurn("tutor", "Stell dir vor, du hast drei Schulden von je zwei Euro.");
    events.onCorrection("Stell dir vor, du hast");
    await seconds(15);
    expect(server.stored.get(2)).toBe("Stell dir vor, du hast");
    expect(server.beats.at(-1)?.turns).toHaveLength(1);
  });

  it("keeps the student's place when their words come after the answer", async () => {
    const call = dial();
    const { events } = pickUp(call);
    events.onTurn("student", "");
    events.onTurn("tutor", "Genau");
    await seconds(16);
    expect([...server.stored]).toEqual([[1, "Genau"]]); // nothing to say about the empty one yet
    events.onCorrection("Minus sechs", "student");
    events.onCorrection("Genau, minus sechs.");
    await seconds(15);
    expect([...server.stored].sort(([a], [b]) => a - b)).toEqual([
      [0, "Minus sechs"],
      [1, "Genau, minus sechs."],
    ]);
  });

  it("passes on what only the browser knows, but only about the current connection", async () => {
    const call = dial();
    const { events } = pickUp(call);
    const usage = { audioInSeconds: 3, audioOutSeconds: 4, tokens: { textIn: 1, textInCached: 0, audioIn: 2, audioInCached: 0, textOut: 0, audioOut: 5 } };
    events.onReport({ resumeHandle: "memory", usage });
    await seconds(16);
    expect(server.beats.at(-1)).toMatchObject({ event: "beat", resumeHandle: "memory", usage });
    expect(await events.renew()).toEqual({ token: "next", renewAfterSeconds: undefined });
    events.onClosed("lost");
    await seconds(2);
    expect(server.beats.at(-1)).toMatchObject({ event: "close", usage });
    pickUp(call);
    await seconds(16);
    expect(server.beats.at(-1)).not.toHaveProperty("usage");
    expect(await events.renew()).toBeNull();
  });

  it("corrects its clock with the server's", async () => {
    const call = dial();
    pickUp(call);
    await seconds(10);
    server.remaining = 1000;
    await seconds(6);
    expect(call.getSnapshot().remainingSeconds).toBeLessThanOrEqual(985);
  });

  it("keeps going when a heartbeat gets lost", async () => {
    const call = dial();
    pickUp(call);
    await seconds(20);
    server.offline = true;
    await seconds(60);
    expect(call.getSnapshot()).toMatchObject({ phase: "live", remainingSeconds: 3520 });
    server.offline = false;
    await seconds(15);
    expect(server.remaining).toBeCloseTo(3510, 0);
  });

  it("gives up on a line that never opens, and lets the server refund", async () => {
    const call = dial();
    await seconds(50);
    expect(server.ends).toEqual(["connection_failure"]);
    expect(call.getSnapshot().phase).toBe("over");
  });

  it("ends when the tutor says goodbye", async () => {
    const call = dial();
    const { events } = pickUp(call);
    await seconds(30);
    events.onTurn("tutor", "Bis bald!");
    events.onClosed("goodbye");
    await seconds(1);
    expect(server.ends).toEqual(["tutor_ended"]);
    expect([...server.stored.values()]).toEqual(["Bis bald!"]);
    expect(call.getSnapshot()).toMatchObject({ phase: "over", connection: null });
  });

  it("tries again if hanging up doesn't reach the server", async () => {
    const call = dial();
    pickUp(call);
    await seconds(5);
    server.offline = true;
    call.hangUp();
    await seconds(1);
    expect(call.getSnapshot()).toMatchObject({ phase: "ending", connection: null });
    server.offline = false;
    await seconds(1);
    expect(server.ends).toEqual(["student_ended"]);
    expect(call.getSnapshot().phase).toBe("over");
  });
});

describe("time warnings", () => {
  it("tells the tutor at five minutes and asks it to speak if it stays silent", async () => {
    const call = dial(330);
    const { line } = pickUp(call);
    await seconds(29);
    expect(line.told).toEqual([]);
    await seconds(2);
    expect(line.told).toHaveLength(1);
    expect(line.told[0]).toContain("5 minutes are left");
    expect(line.asked).toEqual([]);
    await seconds(21);
    expect(line.asked).toHaveLength(1);
  });

  it("doesn't nudge a tutor who already answered", async () => {
    const call = dial(310);
    const { line, events } = pickUp(call);
    await seconds(12);
    events.onTurn("tutor", "Wir haben noch fünf Minuten. Weiter geht's.");
    await seconds(40);
    expect(line.told).toHaveLength(1);
    expect(line.asked).toEqual([]);
  });

  it("starts the wrap-up at two minutes", async () => {
    const call = dial(125);
    const { line, events } = pickUp(call);
    await seconds(6);
    expect(line.told).toHaveLength(1);
    expect(line.told[0]).toContain("2 minutes are left");
    events.onTurn("tutor", "Fassen wir zusammen.");
    await seconds(30);
    expect(line.asked).toEqual([]);
  });

  it("lets the tutor finish its goodbye at 0:00, then hangs up", async () => {
    const call = dial(3);
    const { line, events } = pickUp(call);
    await seconds(4);
    expect(call.getSnapshot()).toMatchObject({ phase: "goodbye", remainingSeconds: 0 });
    expect(line.asked.at(-1)).toContain("time is up");
    expect(server.status).toBe("ended"); // the credit is settled before the goodbye is over
    events.onSpeaking(true);
    events.onTurn("tutor", "Das war stark. Üb morgen die Brüche. Tschüss!");
    await seconds(8);
    expect(call.getSnapshot().phase).toBe("goodbye");
    events.onSpeaking(false);
    await seconds(3);
    expect(call.getSnapshot().phase).toBe("over");
    expect(server.ends).toEqual(["time_limit"]);
    expect([...server.stored.values()]).toEqual(["Das war stark. Üb morgen die Brüche. Tschüss!"]);
  });

  it("waits for an answer if the tutor's last words are a question, but not forever", async () => {
    const call = dial(1);
    const { events } = pickUp(call);
    await seconds(2);
    events.onSpeaking(true);
    events.onTurn("tutor", "Was willst du als Nächstes lernen?");
    events.onSpeaking(false);
    await seconds(5);
    expect(call.getSnapshot().phase).toBe("goodbye");
    await seconds(5);
    expect(call.getSnapshot().phase).toBe("over");

    const silent = dial(1);
    server.status = "active";
    pickUp(silent);
    await seconds(38);
    expect(silent.getSnapshot().phase).toBe("over");
  });

  it("obeys the server if that says the time is up", async () => {
    const call = dial(600);
    pickUp(call);
    await seconds(10);
    server.remaining = 0;
    await seconds(6);
    expect(call.getSnapshot().phase).toBe("goodbye");
  });
});

describe("a dropped connection", () => {
  it("stops the clock and reconnects by itself into the same call", async () => {
    const call = dial();
    const { events } = pickUp(call);
    await seconds(100);
    events.onClosed("lost");
    expect(call.getSnapshot()).toMatchObject({ phase: "interrupted", connection: null, remainingSeconds: 3500 });
    await seconds(2);
    expect(call.getSnapshot()).toMatchObject({ phase: "connecting", remainingSeconds: 3500 });
    pickUp(call).events.onTurn("tutor", "Da bin ich wieder.");
    await seconds(10);
    expect(call.getSnapshot()).toMatchObject({ phase: "live", remainingSeconds: 3490 });
    await seconds(10);
    expect(server.stored.get(10_000)).toBe("Da bin ich wieder.");
  });

  it("waits while the phone is offline", async () => {
    const call = dial();
    const { events } = pickUp(call);
    await seconds(20);
    online = false;
    server.offline = true;
    events.onClosed("lost");
    await seconds(60);
    expect(call.getSnapshot()).toMatchObject({ phase: "interrupted", resumeSeconds: 540 });
    online = true;
    server.offline = false;
    call.online();
    await seconds(1);
    expect(call.getSnapshot().phase).toBe("connecting");
  });

  it("asks the student after two failed attempts", async () => {
    const call = dial();
    const { events } = pickUp(call);
    await seconds(20);
    server.nextReconnect = { ok: false, error: "voiceUnavailable" };
    events.onClosed("lost");
    await seconds(2);
    expect(call.getSnapshot()).toMatchObject({ phase: "interrupted", reconnectFailed: true });
    server.nextReconnect = { ok: false, error: "voiceUnavailable" };
    await seconds(60);
    expect(call.getSnapshot()).toMatchObject({ phase: "interrupted", reconnectFailed: true });
    await call.reconnect();
    expect(call.getSnapshot().phase).toBe("connecting");
  });

  it("doesn't call back by itself when the provider hung up after a long silence", async () => {
    const call = dial();
    const { events } = pickUp(call);
    await seconds(20);
    events.onClosed("hung_up");
    await seconds(30);
    expect(call.getSnapshot().phase).toBe("interrupted");
  });

  it("ends after ten minutes", async () => {
    const call = dial();
    const { events } = pickUp(call);
    await seconds(20);
    online = false;
    events.onClosed("lost");
    await seconds(601);
    expect(server.ends).toEqual(["grace_expired"]);
    expect(call.getSnapshot().phase).toBe("over");
  });

  it("ignores the old connection once there is a new one", async () => {
    const call = dial();
    const old = pickUp(call).events;
    await seconds(20);
    old.onClosed("lost");
    await seconds(2);
    pickUp(call);
    old.onTurn("tutor", "Echo");
    old.onClosed("lost");
    expect(call.getSnapshot()).toMatchObject({ phase: "live", turns: [] });
  });

  it("steps back when the call continues on another device", async () => {
    const call = dial();
    pickUp(call);
    await seconds(5);
    server.conversation = "conv_elsewhere";
    await seconds(15);
    expect(call.getSnapshot()).toMatchObject({ phase: "over", elsewhere: true, connection: null });
    expect(server.ends).toEqual([]);
  });
});

describe("leaving and coming back", () => {
  it("tells the server when the page closes", async () => {
    const call = dial();
    const { events } = pickUp(call);
    await seconds(3);
    events.onTurn("student", "Moment");
    call.leave();
    expect(server.left).toMatchObject([{ event: "close", conversationId: "conv_0", turns: [{ text: "Moment" }] }]);
  });

  it("stays quiet if React only pretends to unmount", () => {
    const call = dial();
    call.leave();
    call.start();
    expect(server.left).toEqual([]);
    expect(pickUp(call).line).toBeDefined();
    expect(call.getSnapshot().phase).toBe("live");
  });

  it("waits for a tap after a reload", async () => {
    server.status = "paused";
    const call = new CallController({ state: { ...server.state(), resumeSeconds: 300 }, connection: null, turns: [], api: server });
    call.start();
    await seconds(10);
    expect(call.getSnapshot()).toMatchObject({ phase: "interrupted", resumeSeconds: 290 });
    await call.reconnect();
    pickUp(call);
    expect(call.getSnapshot().phase).toBe("live");
  });
});

describe("changing the mode", () => {
  it("by tapping: the tutor gets the instructions and starts", async () => {
    const call = dial();
    const { line } = pickUp(call);
    call.setMode("quiz");
    expect(line.told[0]).toContain("Quiz & Active Recall");
    expect(line.told[0]).toContain("Ask one question at a time");
    expect(line.asked).toHaveLength(1);
    await seconds(1);
    expect(server.mode).toBe("quiz");
  });

  it("by voice: the screen follows the server", async () => {
    const call = dial();
    const { events, line } = pickUp(call);
    await seconds(2);
    server.mode = "exam_drill";
    events.onTool("switch_mode");
    await seconds(1);
    expect(call.getSnapshot().mode).toBe("exam_drill");
    expect(line.told).toEqual([]);
  });

  it("isn't undone by an answer from before the change", async () => {
    const call = dial();
    pickUp(call); // the first heartbeat is on its way and will say "socratic"
    call.setMode("explainer");
    await seconds(1);
    expect(call.getSnapshot().mode).toBe("explainer");
  });
});
