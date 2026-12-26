/**
 * Tries out your real keys with the app's own code, before students do.
 * Costs a few cents. Reads .env.local.
 *
 *   npm run check:live              everything that is configured
 *   npm run check:live -- ai        chat models and search
 *   npm run check:live -- voice     a one-minute test call with Gemini Live
 */
import { existsSync } from "node:fs";

import { generateText, streamText } from "ai";

import { embedTexts } from "../src/lib/ai/embeddings";
import { listRoutes } from "../src/lib/ai/free-router";
import { serverEnv } from "../src/lib/env";
import { GeminiLine, type LineSocket } from "../src/lib/voice/client/gemini-live/line";
import type { Player } from "../src/lib/voice/client/gemini-live/audio";
import { INPUT_RATE, OUTPUT_RATE } from "../src/lib/voice/client/gemini-live/protocol";
import { Resampler } from "../src/lib/voice/client/gemini-live/resampler";
import { FRAME } from "../src/lib/voice/client/gemini-live/speech-gate";
import { createGeminiLiveProvider } from "../src/lib/voice/gemini-live";
import type { VoiceBriefing } from "../src/lib/voice/provider";
import type { CloseReason } from "../src/lib/voice/client/transport";
import type { VoiceUsage } from "../src/lib/voice/types";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");
const wanted = process.argv.slice(2);
const env = serverEnv();
let problems = 0;

const good = (text: string) => console.log(`  ✓ ${text}`);
const bad = (text: string, error?: unknown) => {
  problems += 1;
  console.log(`  ✗ ${text}${error ? `\n    ${String(error instanceof Error ? error.message : error).slice(0, 400)}` : ""}`);
};
const skipped = (text: string) => console.log(`  – ${text}`);
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function section(name: string, title: string, run: () => Promise<void>) {
  if (wanted.length > 0 && !wanted.includes(name)) return;
  console.log(`\n${title}`);
  await run().catch((error: unknown) => bad("stopped", error));
}

await section("ai", "Chat, notes and search", async () => {
  if (env.AI_PROVIDER !== "free-router") skipped(`AI_PROVIDER is ${env.AI_PROVIDER}, so the free router isn't used`);
  const routes = env.AI_PROVIDER === "free-router" ? listRoutes(env) : [];
  if (env.AI_PROVIDER === "free-router" && routes.length === 0) bad("no provider has a key. Set GROQ_API_KEY.");
  const JPEG = await (await import("sharp")).default({ create: { width: 64, height: 64, channels: 3, background: "#c62e2a" } }).jpeg().toBuffer();
  for (const route of routes) {
    const began = Date.now();
    try {
      const { textStream } = streamText({
        model: route.model,
        maxRetries: 0,
        maxOutputTokens: 400,
        onError: () => {},
        messages: [{ role: "user", content: "Antworte mit genau einem Satz: Was ist ein Primfaktor?" }],
        abortSignal: AbortSignal.timeout(30_000),
      });
      let first = 0;
      let text = "";
      for await (const part of textStream) {
        first ||= Date.now() - began;
        text += part;
      }
      if (!text.trim()) throw new Error("empty answer");
      good(`${route.id}: first word after ${(first / 1000).toFixed(1)} s, "${text.trim().slice(0, 70)}"${route.paid ? " (paid)" : ""}`);
    } catch (error) {
      bad(route.id, error);
      continue;
    }
    if (!route.sees) continue;
    await generateText({
      model: route.model,
      maxRetries: 0,
      maxOutputTokens: 300,
      messages: [{ role: "user", content: [{ type: "file", data: JPEG, mediaType: "image/jpeg" }, { type: "text", text: "Welche Farbe? Ein Wort." }] }],
      abortSignal: AbortSignal.timeout(30_000),
    }).then(({ text }) => good(`${route.id}: sees photos ("${text.trim().slice(0, 30)}")`), (error) => bad(`${route.id}: photos`, error));
  }
  const { vectors, provider, model } = await embedTexts([{ text: "Satz des Pythagoras" }], "query");
  if (vectors[0]?.length) good(`search: ${provider}, ${model}`);
});

await section("voice", "A test call", async () => {
  if (env.VOICE_PROVIDER !== "gemini-live") return skipped(`VOICE_PROVIDER is ${env.VOICE_PROVIDER}`);
  const provider = createGeminiLiveProvider();
  const briefing: VoiceBriefing = {
    sessionId: "00000000-0000-4000-8000-000000000000",
    greeting: "Hallo! Das ist ein kurzer Testanruf. Hörst du mich gut?",
    language: "de",
    mode: "socratic",
    student: { name: "Mia", schoolLevel: null, learningGoal: null, language: "de", knowledgeSummary: "", today: new Date().toDateString(), exams: [] },
    topic: null,
    material: { documents: [] },
    earlier: "",
    remainingSeconds: 3600,
    connectedSeconds: 0,
    resumeHandle: null,
  };

  const began = Date.now();
  const access = await provider.connect(briefing);
  good(`Google gave us a token in ${Date.now() - began} ms`);

  const sockets: WebSocket[] = [];
  const said: { role: string; text: string }[] = [];
  const tools: { name: string; args: object }[] = [];
  let sound: Int16Array[] = [];
  let usage: VoiceUsage | null = null;
  let handle: string | undefined;
  let closed: CloseReason | "never" | null = null;
  let firstSound = 0;
  const speaker: Omit<Player, "received"> & { until: number; received: number } = {
    until: 0,
    received: 0,
    get busy() {
      return Date.now() < this.until;
    },
    play(pcm) {
      firstSound ||= Date.now();
      sound.push(pcm);
      this.received += pcm.length / OUTPUT_RATE;
      this.until = Math.max(this.until, Date.now()) + (pcm.length / OUTPUT_RATE) * 1000;
    },
    nextAnswer() {
      this.received = 0;
    },
    flush() {
      this.until = 0;
      return this.received;
    },
    level: () => 0,
  };
  const line = new GeminiLine({
    connection: { ...access, renewAfterSeconds: undefined, provider: "gemini-live", language: "de", firstSeq: 0 },
    player: speaker,
    openSocket: (url) => {
      // LIVE_CHECK_SOCKET is only for testing this script without Google.
      const socket = new WebSocket(process.env.LIVE_CHECK_SOCKET ? url.replace(/^wss:\/\/[^/]+/, process.env.LIVE_CHECK_SOCKET) : url);
      sockets.push(socket);
      return socket as LineSocket;
    },
    callTool: async (name, args) => {
      tools.push({ name, args });
      return { results: [{ document: "Mathe-Skript.pdf", page: "12", text: "Der Nenner ist die Zahl unter dem Bruchstrich." }] };
    },
    events: {
      onOpen: () => good(`the line is open after ${Date.now() - began} ms: Google accepts our setup`),
      onClosed: (reason) => (closed = reason),
      onFailed: () => (closed = "never"),
      onTurn: (role, text) => said.push({ role, text }),
      onCorrection: (text, role = "tutor") => {
        const turn = said.findLast((item) => item.role === role);
        if (turn) turn.text = text;
      },
      onSpeaking: () => {},
      onTool: () => {},
      onReport: (report) => {
        usage = report.usage ?? usage;
        handle = report.resumeHandle ?? handle;
      },
      renew: async () => null,
    },
  });
  /** Until the tutor has said something new and is quiet again. */
  const answer = async (turnsBefore: number, seconds = 25) => {
    const end = Date.now() + seconds * 1000;
    while (Date.now() < end && closed === null) {
      await wait(200);
      if (said.filter(({ role }) => role === "tutor").length > turnsBefore && !speaker.busy && sound.length > 0) {
        await wait(1200);
        if (!speaker.busy) return said.findLast(({ role }) => role === "tutor")?.text ?? "";
      }
    }
    return "";
  };
  const tutorTurns = () => said.filter(({ role }) => role === "tutor").length;

  try {
    await line.start();
    if (closed) return bad(`Google refused the call. If the message above names a field, look for it in src/lib/voice/gemini-setup.ts.`);
    const greeting = await answer(0);
    if (!greeting) return bad("the tutor doesn't speak");
    good(`the tutor speaks after ${firstSound - began} ms: "${greeting.slice(0, 80)}"`);

    // The tutor's own greeting, played back as if the student had said it.
    const voice = sound;
    sound = [];
    let before = tutorTurns();
    const frames: Float32Array[] = [];
    const resampler = new Resampler(OUTPUT_RATE, (frame) => frames.push(frame));
    for (const pcm of voice) resampler.push(Float32Array.from(pcm, (sample) => sample / 0x8000));
    for (const frame of [...frames, ...Array.from({ length: 90 }, () => new Float32Array(FRAME))]) {
      line.hear(frame);
      await wait((FRAME / INPUT_RATE) * 1000);
    }
    const reaction = await answer(before);
    const heard = said.findLast(({ role }) => role === "student")?.text;
    if (heard) good(`the microphone works, understood: "${heard.slice(0, 80)}"`);
    else bad("Google didn't understand the test recording");
    if (!reaction) bad("no answer to what was said");

    before = tutorTurns();
    sound = [];
    line.prompt("[System] Test: call search_materials with the query 'Nenner', then say in one short German sentence what you found.");
    const found = await answer(before, 30);
    if (tools.length > 0) good(`tools work: ${tools[0].name}(${JSON.stringify(tools[0].args)}), then "${found.slice(0, 80)}"`);
    else bad(`the tutor didn't use the tool, but said "${found.slice(0, 80)}"`);

    if (!handle) bad("Google sent no handle for resuming, so dropped calls start over with a transcript");
    else {
      before = tutorTurns();
      sound = [];
      sockets.at(-1)?.close();
      await wait(4000);
      if (closed !== null || sockets.length < 2) bad(`the call didn't come back after a drop (${String(closed)})`);
      else {
        line.prompt("[System] Test: say in one short German sentence which word you looked up a moment ago.");
        const memory = await answer(before, 30);
        if (/nenner/i.test(memory)) good(`comes back after a drop and remembers: "${memory.slice(0, 80)}"`);
        else bad(`came back after a drop, but without its memory: "${memory.slice(0, 80)}"`);
      }
    }
    await provider.renew?.({ ...briefing, connectedSeconds: 200, remainingSeconds: 3400 });
    good("the next token for long calls works");
  } finally {
    line.close();
  }
  const used = usage as VoiceUsage | null;
  if (!used) return bad("Google sent no usage, so /admin can only estimate the costs");
  const minutes = (Date.now() - began) / 60_000;
  good(
    `this test: ${used.audioInSeconds.toFixed(0)} s heard, ${used.audioOutSeconds.toFixed(0)} s spoken, $${(provider.costOf?.(used) ?? 0).toFixed(4)} in ${minutes.toFixed(1)} minutes. ` +
      "Longer calls cost more per minute, because Google bills what is still in memory with every turn. Compare /admin with your Google bill after the first real calls.",
  );
});

console.log(problems === 0 ? "\nAll good.\n" : `\n${problems} problem${problems === 1 ? "" : "s"}, see above.\n`);
process.exit(problems === 0 ? 0 : 1);
