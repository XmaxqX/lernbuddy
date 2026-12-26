import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AGENT_TOOLS, AGENT_VARIABLES, END_CALL_TOOL, fillPrompt, GEMINI_PROMPT } from "@/lib/voice/agent";
import { cues } from "@/lib/voice/cues";
import { GEMINI_LIVE_MODEL, geminiCost, geminiSetup, lockedFields } from "@/lib/voice/gemini-setup";
import type { Player } from "@/lib/voice/client/gemini-live/audio";
import { GeminiLine, type LineSocket } from "@/lib/voice/client/gemini-live/line";
import { fromBase64, parseMessage, type ServerMessage, toBase64, UsageMeter } from "@/lib/voice/client/gemini-live/protocol";
import { Resampler } from "@/lib/voice/client/gemini-live/resampler";
import { FRAME, SpeechGate } from "@/lib/voice/client/gemini-live/speech-gate";
import type { VoiceConnection } from "@/lib/voice/types";

/* eslint-disable @typescript-eslint/no-explicit-any -- messages of a protocol, checked by the tests themselves */

/** Google's end of one WebSocket. */
class FakeSocket implements LineSocket {
  readyState: LineSocket["readyState"] = 0;
  binaryType: LineSocket["binaryType"] = "blob";
  onopen: LineSocket["onopen"] = null;
  onmessage: LineSocket["onmessage"] = null;
  onclose: LineSocket["onclose"] = null;
  onerror: LineSocket["onerror"] = null;
  sent: any[] = [];
  closed = false;

  constructor(
    readonly url: string,
    accepts: boolean,
  ) {
    setTimeout(() => {
      if (this.closed) return;
      if (!accepts) return this.drop(1008);
      this.readyState = 1;
      this.onopen?.();
    });
  }
  send(text: string) {
    const message = JSON.parse(text);
    this.sent.push(message);
    if (message.setup) setTimeout(() => this.says({ setupComplete: {} }));
  }
  /** Google mostly sends JSON in binary frames. */
  says(message: ServerMessage) {
    this.onmessage?.({ data: new TextEncoder().encode(JSON.stringify(message)).buffer });
  }
  close() {
    this.readyState = 3;
    this.closed = true;
  }
  drop(code = 1006) {
    this.close();
    this.onclose?.({ code, reason: "" });
  }
  get texts() {
    return this.sent.flatMap(({ clientContent: content }) =>
      content ? [{ text: content.turns.map((turn: any) => turn.parts[0].text).join("\n"), answer: content.turnComplete }] : [],
    );
  }
  get audio() {
    return this.sent.filter(({ realtimeInput }) => realtimeInput?.audio).length;
  }
}

class FakePlayer implements Player {
  busy = false;
  received = 0;
  /** What the student has heard when something cuts the tutor off. */
  heard = 0;
  private fresh = true;
  play(pcm: Int16Array) {
    if (this.fresh) this.received = 0;
    this.fresh = false;
    this.received += pcm.length / 24_000;
    this.busy = true;
  }
  nextAnswer() {
    this.fresh = true;
  }
  flush() {
    this.busy = false;
    this.fresh = true;
    return this.heard;
  }
  level = () => 0;
}

const connection = (extra: Partial<VoiceConnection> = {}): VoiceConnection => ({
  provider: "gemini-live",
  conversationId: "gemini_1",
  token: "auth_tokens/one",
  language: "de",
  variables: { greeting: "Hallo Mia!" },
  firstSeq: 0,
  toolToken: "signed",
  ...extra,
});

let sockets: FakeSocket[];
let accepts: boolean[];
let player: FakePlayer;
let line: GeminiLine;
let events: Record<string, ReturnType<typeof vi.fn>>;
let callTool: ReturnType<typeof vi.fn>;

const seconds = (count: number) => vi.advanceTimersByTimeAsync(count * 1000);
const last = () => sockets.at(-1)!;
/** The student's voice and silence, frame by frame. */
const speak = (count = 10) => Array.from({ length: count }, () => line.hear(new Float32Array(FRAME).fill(0.2)));
const beQuiet = (count = 80) => Array.from({ length: count }, () => line.hear(new Float32Array(FRAME)));
/** One second of the tutor's voice, with its text. */
const says = (text: string, socket = last()) =>
  socket.says({
    serverContent: { outputTranscription: { text }, modelTurn: { parts: [{ inlineData: { data: toBase64(new Int16Array(24_000)) } }] } },
  });
const done = () => {
  player.busy = false;
  last().says({ serverContent: { turnComplete: true } });
};
const turns = () => {
  const list: { role: string; text: string }[] = [];
  const calls = [
    ...events.onTurn.mock.calls.map(([role, text], i) => ({ order: events.onTurn.mock.invocationCallOrder[i], run: () => list.push({ role, text }) })),
    ...events.onCorrection.mock.calls.map(([text, role = "tutor"], i) => ({
      order: events.onCorrection.mock.invocationCallOrder[i],
      run: () => (list.findLast((turn) => turn.role === role)!.text = text),
    })),
  ];
  for (const { run } of calls.sort((a, b) => a.order - b.order)) run();
  return list.map(({ role, text }) => `${role}: ${text}`);
};

async function dial(extra: Partial<VoiceConnection> = {}) {
  line = new GeminiLine({
    connection: connection(extra),
    events: events as any,
    player,
    openSocket: (url) => {
      const socket = new FakeSocket(url, accepts.shift() ?? true);
      sockets.push(socket);
      return socket;
    },
    callTool: callTool as any,
  });
  const started = line.start();
  await seconds(0.1);
  return started;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  sockets = [];
  accepts = [];
  player = new FakePlayer();
  callTool = vi.fn(async () => ({ results: [] }));
  events = Object.fromEntries(
    ["onOpen", "onClosed", "onFailed", "onTurn", "onCorrection", "onSpeaking", "onTool", "onReport"].map((name) => [name, vi.fn()]),
  );
  events.renew = vi.fn(async () => ({ token: "auth_tokens/two" }));
});
afterEach(() => {
  line?.close();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("a call with Gemini Live", () => {
  it("connects with the token and lets the tutor speak first", async () => {
    await dial();
    expect(last().url).toMatch(/BidiGenerateContentConstrained\?access_token=auth_tokens\/one$/);
    expect(last().sent[0]).toEqual({ setup: { model: "models/gemini-live-1", sessionResumption: {} } });
    expect(events.onOpen).toHaveBeenCalledOnce();
    expect(last().texts).toEqual([{ text: expect.stringContaining('"Hallo Mia!"'), answer: true }]);
  });

  it("keeps the order of question and answer, even when the student's words arrive last", async () => {
    await dial();
    says("Hallo Mia! ");
    says("Was übst du?");
    done();
    speak();
    beQuiet();
    says("Gut, dann los."); // the answer comes before the text of the question
    last().says({ serverContent: { inputTranscription: { text: "Ich übe" } } });
    done();
    last().says({ serverContent: { inputTranscription: { text: " Brüche." } } });
    speak();
    last().says({ serverContent: { inputTranscription: { text: "Moment" } } });
    says("Klar.");
    expect(turns()).toEqual(["tutor: Hallo Mia! Was übst du?", "student: Ich übe Brüche.", "tutor: Gut, dann los.", "student: Moment", "tutor: Klar."]);
  });

  it("only keeps what was really said when the student interrupts", async () => {
    await dial();
    for (const text of ["Zuerst ", "zählen wir ", "die Nenner ", "zusammen."]) says(text);
    player.heard = 1.2;
    last().says({ serverContent: { interrupted: true } });
    expect(player.busy).toBe(false);
    expect(turns()).toEqual(["tutor: Zuerst zählen wir …"]);
  });

  it("whispers hints to the tutor only when nobody speaks, but asks at once", async () => {
    await dial();
    says("Lange Erklärung");
    line.inform("[System] Hint");
    expect(last().texts).toHaveLength(1);
    done();
    expect(last().texts.at(-1)).toEqual({ text: "[System] Hint", answer: false });

    says("Noch eine Erklärung");
    line.inform("[System] New mode");
    line.prompt("[System] Begin");
    expect(last().texts.at(-1)).toEqual({ text: "[System] New mode\n[System] Begin", answer: true });
    expect(player.busy).toBe(false); // the old answer stops
  });

  it("doesn't send silence, but every word from its first sound", async () => {
    await dial();
    beQuiet(200);
    expect(last().audio).toBe(0);
    speak(10);
    expect(last().audio).toBe(13); // 0.4 seconds up to the third loud frame, and 7 more frames, two in each message
    beQuiet(100);
    const { length } = last().sent;
    expect(last().sent[length - 1]).toEqual({ realtimeInput: { audioStreamEnd: true } });
    beQuiet(100);
    expect(last().sent).toHaveLength(length);
    line.muted = true;
    speak(20);
    expect(last().sent).toHaveLength(length);
  });

  it("shows signs of life before Google hangs up after two silent minutes", async () => {
    await dial();
    done();
    line.muted = true; // so that the tutor isn't asked to speak up either
    await seconds(50);
    expect(last().audio).toBe(1);
    await seconds(50);
    expect(last().audio).toBe(2);
  });

  it("asks the tutor for a hint after a long silence, once, and ends the call when nobody is there", async () => {
    await dial();
    done();
    await seconds(46);
    expect(last().texts.at(-1)).toEqual({ text: cues.silence, answer: true });
    await seconds(120);
    expect(last().texts.filter(({ text }) => text === cues.silence)).toHaveLength(1);
    await seconds(450);
    expect(events.onClosed).toHaveBeenCalledExactlyOnceWith("hung_up");
  });

  it("reminds the tutor of what was said before the window moved on", async () => {
    await dial();
    says("Was ist ein Nenner?");
    done();
    await seconds(120);
    speak();
    last().says({ serverContent: { inputTranscription: { text: "Die Zahl unten." } } });
    beQuiet();
    says("Genau.");
    done();
    await seconds(121);
    const recap = last().texts.findLast(({ text }) => text.includes("For your memory"));
    expect(recap).toMatchObject({ answer: false, text: expect.stringContaining("You: Was ist ein Nenner?\nStudent: Die Zahl unten.\nYou: Genau.") });
  });
});

describe("tools", () => {
  const call = (name: string, args?: object) => last().says({ toolCall: { functionCalls: [{ id: "f1", name, args: args as any }] } });

  it("go to our server, and the answer back to Google", async () => {
    await dial();
    call("search_materials", { query: "Nenner" });
    await seconds(0);
    expect(callTool).toHaveBeenCalledWith("search_materials", { query: "Nenner" });
    expect(last().sent.at(-1)).toEqual({ toolResponse: { functionResponses: [{ id: "f1", name: "search_materials", response: { results: [] } }] } });
    expect(events.onTool).toHaveBeenCalledWith("search_materials");
  });

  it("don't leave the tutor hanging when something goes wrong", async () => {
    await dial();
    callTool.mockRejectedValueOnce(new Error("500"));
    call("read_notes");
    await seconds(0);
    expect(last().sent.at(-1).toolResponse.functionResponses[0].response).toHaveProperty("error");
    callTool.mockReturnValueOnce(new Promise(() => {}));
    call("read_notes");
    await seconds(12);
    expect(last().sent.at(-1).toolResponse.functionResponses[0].response).toHaveProperty("error");
    expect(events.onTool).not.toHaveBeenCalled();
  });

  it("are not answered once the student has interrupted", async () => {
    await dial();
    call("search_materials", { query: "x" });
    last().says({ toolCallCancellation: { ids: ["f1"] } });
    await seconds(1);
    expect(last().sent.some((message) => message.toolResponse)).toBe(false);
  });

  it("hang up only after the last word", async () => {
    await dial();
    says("Bis bald!");
    call("end_call");
    await seconds(3);
    expect(events.onClosed).not.toHaveBeenCalled();
    done();
    await seconds(1);
    expect(events.onClosed).toHaveBeenCalledExactlyOnceWith("goodbye");
    expect(last().closed).toBe(true);
  });
});

describe("changing connections", () => {
  const remember = (newHandle = "memory-1") => last().says({ sessionResumptionUpdate: { newHandle, resumable: true } });

  it("comes back by itself after a drop, with the memory and the words from in between", async () => {
    await dial();
    done();
    remember();
    last().drop();
    speak(20);
    await seconds(0.1);
    expect(sockets).toHaveLength(2);
    expect(last().sent[0].setup.sessionResumption).toEqual({ handle: "memory-1" });
    expect(last().audio).toBeGreaterThan(5);
    expect(events.onClosed).not.toHaveBeenCalled();
    // The tutor wasn't speaking, so there is nothing to repeat.
    expect(last().texts).toEqual([]);
  });

  it("lets the tutor repeat a sentence that broke off", async () => {
    await dial();
    remember();
    says("Der Nenner ist");
    last().drop();
    await seconds(0.1);
    expect(last().texts).toEqual([{ text: cues.brokenOff, answer: true }]);
  });

  it("tells the app when it can't get back", async () => {
    await dial();
    last().drop(); // no memory yet
    expect(events.onClosed).toHaveBeenCalledExactlyOnceWith("lost");

    events.onClosed.mockClear();
    await dial();
    remember();
    accepts = [false, false];
    last().drop();
    await seconds(3);
    expect(events.onClosed).toHaveBeenCalledExactlyOnceWith("lost");
  });

  it("moves before Google closes the connection, in a quiet moment", async () => {
    await dial();
    remember();
    says("Ich erkläre gerade");
    const old = last();
    old.says({ goAway: { timeLeft: "50s" } });
    await seconds(5);
    expect(sockets).toHaveLength(1);
    remember("memory-2");
    done();
    await seconds(1);
    expect(sockets).toHaveLength(2);
    expect(last().sent[0].setup.sessionResumption).toEqual({ handle: "memory-2" });
    expect(old.closed).toBe(true);
    expect(events.onClosed).not.toHaveBeenCalled();
  });

  it("stays on the old connection when the new one fails, and tries again", async () => {
    await dial();
    done();
    remember();
    const old = last();
    accepts = [false];
    old.says({ goAway: { timeLeft: "60s" } });
    await seconds(1);
    expect(sockets).toHaveLength(2);
    expect(old.closed).toBe(false);
    speak();
    expect(old.audio).toBeGreaterThan(0);
    beQuiet();
    await seconds(8);
    expect(sockets).toHaveLength(3);
    expect(old.closed).toBe(true);
  });

  it("asks for the next token before the first one runs out", async () => {
    await dial({ renewAfterSeconds: 182 });
    done();
    remember();
    line.muted = true;
    events.renew.mockResolvedValueOnce(null);
    await seconds(181);
    expect(events.renew).not.toHaveBeenCalled();
    await seconds(2);
    expect(sockets).toHaveLength(1); // that didn't work
    await seconds(9);
    expect(events.renew).toHaveBeenCalledTimes(2);
    expect(last().url).toContain("auth_tokens/two");
    expect(last().sent[0].setup.sessionResumption).toEqual({ handle: "memory-1" });
    await seconds(200);
    expect(events.renew).toHaveBeenCalledTimes(2);
  });

  it("starts over when Google has forgotten the conversation", async () => {
    accepts = [false, true];
    await dial({ resumeHandle: "stale" });
    expect(sockets).toHaveLength(2);
    expect(last().sent[0].setup.sessionResumption).toEqual({});
    expect(events.onOpen).toHaveBeenCalledOnce();
  });

  it("reports a call that never got through", async () => {
    accepts = [false];
    await dial();
    expect(events.onFailed).toHaveBeenCalledOnce();
    expect(events.onOpen).not.toHaveBeenCalled();
  });

  it("hangs up without a word when the student does", async () => {
    await dial();
    line.close();
    await seconds(700);
    expect(last().closed).toBe(true);
    expect(events.onClosed).not.toHaveBeenCalled();
  });
});

describe("costs", () => {
  it("counts every turn with everything Google bills, cached or not", () => {
    const meter = new UsageMeter();
    meter.add({
      promptTokenCount: 5000,
      cachedContentTokenCount: 4000,
      responseTokenCount: 260,
      thoughtsTokenCount: 40,
      promptTokensDetails: [{ modality: "TEXT", tokenCount: 2000 }, { modality: "AUDIO", tokenCount: 3000 }],
      cacheTokensDetails: [{ modality: "TEXT", tokenCount: 1800 }, { modality: "AUDIO", tokenCount: 2200 }],
      responseTokensDetails: [{ modality: "AUDIO", tokenCount: 250 }, { modality: "TEXT", tokenCount: 10 }],
    });
    expect(meter.usage.tokens).toEqual({ textIn: 2000, textInCached: 1800, audioIn: 3000, audioInCached: 2200, textOut: 50, audioOut: 250 });
    // 200 × 0.75 + 1800 × 0.0375 + 800 × 3 + 2200 × 0.15 + 50 × 4.5 + 250 × 12, per million
    expect(geminiCost(meter.usage)).toBeCloseTo(0.0061725, 8);

    // Without details it is rather too expensive than too cheap.
    const plain = new UsageMeter();
    plain.add({ promptTokenCount: 1000, responseTokenCount: 100 });
    expect(geminiCost(plain.usage)).toBeCloseTo((1000 * 3 + 100 * 12) / 1e6, 10);
  });

  it("goes to the server together with Google's memory", async () => {
    await dial();
    speak();
    last().says({ usageMetadata: { promptTokenCount: 10 }, sessionResumptionUpdate: { newHandle: "m", resumable: true } });
    expect(events.onReport).toHaveBeenLastCalledWith({ resumeHandle: "m", usage: expect.objectContaining({ audioInSeconds: expect.any(Number) }) });
  });
});

describe("what we ask of Gemini", () => {
  const setup = geminiSetup({ instructions: "Hi", tools: [...AGENT_TOOLS, END_CALL_TOOL], voice: "Kore", contextTokens: 16_000 });

  it("uses the paid production model and leaves thinking alone", () => {
    expect(GEMINI_LIVE_MODEL).toBe("gemini-live-1");
    expect(JSON.stringify(setup)).not.toMatch(/duplex|thinking/i);
  });

  it("locks everything into the token except the memory of the conversation", () => {
    const locked = lockedFields(setup).split(",");
    for (const field of ["model", "systemInstruction.parts", "tools", "generationConfig.responseModalities", "generationConfig.speechConfig"]) {
      expect(locked).toContain(field);
    }
    expect(locked.some((field) => field.startsWith("sessionResumption"))).toBe(false);
  });

  it("keeps the window of the conversation small", () => {
    expect(setup.contextWindowCompression).toEqual({ triggerTokens: 16_000, slidingWindow: { targetTokens: 8_000 } });
  });

  it("describes the tools the way Google writes them", () => {
    const [{ functionDeclarations: functions }] = setup.tools;
    expect(functions.map(({ name }) => name)).toEqual(["search_materials", "read_notes", "save_plan", "switch_mode", "end_call"]);
    expect(functions[0]).toMatchObject({
      behavior: "BLOCKING",
      parameters: { type: "OBJECT", required: ["query"], properties: { query: { type: "STRING" }, document_ids: { type: "ARRAY", items: { type: "STRING" } } } },
    });
    expect(functions[4]).not.toHaveProperty("parameters");
  });

  it("fills every gap in the prompt, and nothing in what the student wrote", () => {
    const values = Object.fromEntries(AGENT_VARIABLES.map((name) => [name, `<${name}>`]));
    const prompt = fillPrompt(GEMINI_PROMPT, { ...values, material: "Mein Skript über {{student}}" });
    expect(prompt.replace("Mein Skript über {{student}}", "")).not.toContain("{{");
    expect(prompt).toContain("Mein Skript über {{student}}");
    expect(prompt).not.toMatch(/skip_turn|language_detection|secret__/);
  });
});

describe("the microphone", () => {
  const tone = (rate: number, frequency: number, length = rate) => Float32Array.from({ length }, (_, i) => 0.5 * Math.sin((2 * Math.PI * frequency * i) / rate));
  const resample = (rate: number, samples: Float32Array) => {
    const out: number[] = [];
    const resampler = new Resampler(rate, (frame) => out.push(...frame));
    const block = Math.round(rate / 50);
    for (let i = 0; i < samples.length; i += block) resampler.push(samples.subarray(i, i + block));
    return out.slice(400);
  };
  const strength = (samples: number[]) => Math.sqrt(samples.reduce((sum, x) => sum + x * x, 0) / samples.length);

  it.each([48_000, 44_100, 16_000])("turns %i Hz into 16 kHz", (rate) => {
    const out = resample(rate, tone(rate, 440));
    expect(out.length).toBeGreaterThan(15_000);
    expect(out.length).toBeLessThanOrEqual(16_000);
    expect(strength(out)).toBeCloseTo(0.5 / Math.SQRT2, 2);
    const crossings = out.filter((x, i) => i > 0 && x >= 0 && out[i - 1] < 0).length;
    expect(crossings / (out.length / 16_000)).toBeCloseTo(440, -1);
  });

  it("filters what 16 kHz can't carry", () => {
    expect(strength(resample(48_000, tone(48_000, 11_000)))).toBeLessThan(0.01);
  });

  it("gets used to a noisy room", () => {
    const out = { send: vi.fn(), speech: vi.fn(), pause: vi.fn() };
    const gate = new SpeechGate(out);
    const hum = () => gate.push(Float32Array.from({ length: FRAME }, (_, i) => 0.012 * Math.sin(i / 3)));
    for (let i = 0; i < 1500; i += 1) hum();
    out.speech.mockClear();
    for (let i = 0; i < 500; i += 1) hum();
    expect(gate.open).toBe(false);
    for (let i = 0; i < 5; i += 1) gate.push(new Float32Array(FRAME).fill(0.2));
    expect(out.speech).toHaveBeenCalledOnce();
  });
});

it("reads and writes sound without losses, and survives nonsense", () => {
  const pcm = Int16Array.from([0, 1, -1, 32767, -32768]);
  expect(fromBase64(toBase64(pcm))).toEqual(pcm);
  expect(parseMessage("not json")).toEqual({});
  expect(parseMessage(new TextEncoder().encode('{"setupComplete":{}}').buffer)).toEqual({ setupComplete: {} });
});
