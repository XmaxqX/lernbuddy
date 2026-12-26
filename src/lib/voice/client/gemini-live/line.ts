import { cues, greetingCue, recapCue } from "../../cues";
import type { VoiceConnection } from "../../types";
import type { CloseReason, TransportEvents, VoiceTransport } from "../transport";
import type { Player } from "./audio";
import {
  clientMessages,
  durationSeconds,
  fromBase64,
  type FunctionCall,
  INPUT_RATE,
  OUTPUT_RATE,
  parseMessage,
  type ServerMessage,
  socketUrl,
  UsageMeter,
} from "./protocol";
import { SpeechGate } from "./speech-gate";

const MODEL = "models/gemini-live-1";

const FIRST_CONNECT_MS = 12_000;
const NEXT_CONNECT_MS = 6_000;
/** Google hangs up after 120 seconds without any sign of life. */
const KEEP_ALIVE_MS = 45_000;
const NUDGE_AFTER_MS = 45_000;
/** Nobody there any more. The clock stops, and the student can come back. */
const GIVE_UP_AFTER_MS = 600_000;
const RECAP_EVERY_MS = 240_000;
const RECAP_CHARACTERS = 5_000;
/** How long a planned change of connection waits for a moment in which nobody speaks. */
const PATIENCE_MS = 45_000;
const RENEW_RETRY_MS = 8_000;
const TOOL_TIMEOUT_MS = 12_000;
/** After end_call, the last words still have to be heard. */
const LAST_WORDS_MS = { least: 700, most: 12_000 };
/** What was spoken while the connection changed. */
const MAX_HELD_PIECES = 125;
/** The text of a sentence arrives a little before or after its sound. */
const TEXT_AHEAD_SECONDS = 0.4;

const now = () => performance.now();
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** The part of a WebSocket that is needed here, so tests can play Google. */
export type LineSocket = Pick<WebSocket, "send" | "close" | "readyState" | "binaryType"> & {
  onopen: (() => void) | null;
  onmessage: ((event: { data: unknown }) => void) | null;
  onclose: ((event: { code: number; reason: string }) => void) | null;
  onerror: (() => void) | null;
};

export interface LineInput {
  connection: VoiceConnection;
  events: TransportEvents;
  player: Player;
  openSocket: (url: string) => LineSocket;
  /** Passes a request of the tutor on to our server. */
  callTool: (name: string, args: object) => Promise<object>;
}

interface Turn {
  role: "student" | "tutor";
  text: string;
}

/**
 * One conversation with Gemini Live, over as many WebSockets as it takes.
 * Google closes them from time to time, tokens run out, phones change from
 * Wi-Fi to mobile data. As long as Google remembers the conversation, the line
 * moves on to a new socket without telling anybody.
 */
export class GeminiLine implements VoiceTransport {
  muted = false;

  private readonly events: TransportEvents;
  private readonly player: Player;
  private readonly gate: SpeechGate;
  private readonly meter = new UsageMeter();
  private readonly log: Turn[] = [];

  private socket: LineSocket | null = null;
  private token: string;
  /** Google's memory of the conversation, for the next socket. */
  private handle: string | null;
  private ended = false;
  private timer: ReturnType<typeof setInterval> | undefined;

  /** The tutor is answering. Ends with turnComplete or an interruption. */
  private answering = false;
  private readonly tools = new Map<string, FunctionCall>();
  /** What the tutor should know, but only once nobody speaks: any text stops the current answer. */
  private notes: string[] = [];
  /** What the tutor should say as soon as the connection is back. */
  private request: string[] | null = null;
  /** Set while the socket changes: what the microphone picks up in the meantime. */
  private held: Int16Array[] | null = null;
  private planned: { from: number; by: number } | null = null;
  private renewAt: number | null = null;
  private leavingSince: number | null = null;

  private student: Turn | null = null;
  private tutor: { turn: Turn; pieces: { text: string; at: number }[] } | null = null;
  /** The student has said something the tutor hasn't answered yet. */
  private unanswered = false;

  private lastSent = 0;
  private lastSound = 0;
  private lastSpeech = 0;
  private nudged = false;
  private lastRecap = 0;
  private studentLevel = 0;

  constructor(private readonly input: LineInput) {
    this.events = input.events;
    this.player = input.player;
    this.token = input.connection.token;
    this.handle = input.connection.resumeHandle ?? null;
    this.gate = new SpeechGate({ send: this.sendAudio, speech: this.studentSpeaks, pause: () => this.send(clientMessages.audioPause()) });
  }

  async start(): Promise<void> {
    const { connection, events } = this.input;
    let socket: LineSocket;
    try {
      socket = await this.dial(this.handle, FIRST_CONNECT_MS).catch((error: unknown) => {
        if (!this.handle || this.ended) throw error;
        // Google has forgotten the conversation. The tutor's instructions contain a transcript of it.
        this.handle = null;
        return this.dial(null, FIRST_CONNECT_MS);
      });
    } catch (error) {
      if (this.ended) return;
      console.warn("voice:", error);
      this.ended = true;
      events.onFailed();
      return;
    }
    if (this.ended) return socket.close(1000);

    this.socket = socket;
    this.lastSent = this.lastSound = this.lastSpeech = this.lastRecap = now();
    if (connection.renewAfterSeconds) this.renewAt = now() + connection.renewAfterSeconds * 1000;
    this.timer = setInterval(this.tick, 250);
    events.onOpen(this);
    this.prompt(greetingCue(String(connection.variables.greeting ?? "")));
  }

  /** Hangs up without telling anybody, because we wanted to. */
  close(): void {
    this.ended = true;
    clearInterval(this.timer);
    this.player.flush();
    this.socket?.close(1000);
    this.socket = null;
  }

  // --- from the app and the microphone --------------------------------------

  inform = (text: string): void => {
    this.notes.push(text);
    this.passNotes();
  };

  prompt = (text: string): void => {
    const texts = [...this.notes.splice(0), text];
    this.lastSound = now();
    if (this.player.busy) this.cutOff();
    if (this.held) this.request = texts;
    else this.send(clientMessages.text(texts, true));
  };

  levels = (): { student: number; tutor: number } => ({ student: this.studentLevel, tutor: this.player.level() });

  /** 20 milliseconds from the microphone. */
  hear = (frame: Float32Array): void => {
    if (!this.socket && !this.held) return;
    if (this.muted) {
      this.studentLevel = 0;
      this.gate.close();
      return;
    }
    this.studentLevel = Math.min(1, this.gate.push(frame) * 6);
  };

  // --- sockets --------------------------------------------------------------

  /** A new socket, ready to talk. */
  private dial(handle: string | null, patience: number): Promise<LineSocket> {
    return new Promise((resolve, reject) => {
      const socket = this.input.openSocket(socketUrl(this.token));
      socket.binaryType = "arraybuffer";
      const fail = (reason: string) => {
        clearTimeout(timer);
        socket.onopen = socket.onmessage = socket.onclose = null;
        socket.close(1000);
        reject(new Error(`Gemini Live: ${reason}`));
      };
      const timer = setTimeout(() => fail("no answer"), patience);
      socket.onerror = () => {}; // onclose says why
      socket.onclose = ({ code, reason }) => fail(`closed with ${code} ${reason}`);
      socket.onopen = () => socket.send(JSON.stringify(clientMessages.setup(MODEL, handle)));
      socket.onmessage = ({ data }) => {
        if (!parseMessage(data).setupComplete) return;
        clearTimeout(timer);
        socket.onmessage = (event) => this.receive(socket, parseMessage(event.data));
        socket.onclose = (event) => this.lost(socket, event);
        resolve(socket);
      };
    });
  }

  private lost(socket: LineSocket, { code, reason }: { code: number; reason: string }): void {
    if (socket !== this.socket || this.ended) return;
    this.socket = null;
    if (this.leavingSince !== null) return this.finish("goodbye");
    console.warn("voice: connection closed with", code, reason);
    if (this.held) return; // a new one is on its way
    if (!this.handle) return this.finish("lost");
    void this.move();
  }

  /**
   * On to the next socket. When it was planned, the old one stays open until the
   * new one works. When the old one is gone, there are two quick tries before
   * the student hears about it.
   */
  private async move(): Promise<void> {
    this.planned = null;
    this.held = [];
    const wasPlanned = this.socket !== null;
    const midSentence = this.answering || this.tools.size > 0;
    for (const pause of wasPlanned ? [0] : [0, 1200]) {
      if (pause) await wait(pause);
      if (this.ended) return;
      const next = await this.dial(this.handle, NEXT_CONNECT_MS).catch((error: unknown) => console.warn("voice:", error));
      if (this.ended) return next?.close(1000);
      if (!next) continue;

      const old = this.socket;
      this.socket = next;
      old?.close(1000);
      if (!wasPlanned) {
        this.answering = false;
        this.tools.clear();
        if (midSentence) this.request ??= [cues.brokenOff];
      }
      this.release();
      return;
    }
    if (!this.socket) return this.finish("lost");
    // The old one still works. Try again in a moment.
    this.release();
    this.planned = { from: now() + 5_000, by: now() + 10_000 };
  }

  private release(): void {
    const held = this.held ?? [];
    this.held = null;
    for (const pcm of held) this.sendAudio(pcm);
    if (this.request) this.send(clientMessages.text(this.request, true));
    this.request = null;
  }

  private async renew(): Promise<void> {
    this.renewAt = now() + RENEW_RETRY_MS;
    const access = await this.events.renew();
    if (this.ended || !access) return;
    this.token = access.token;
    this.renewAt = access.renewAfterSeconds ? now() + access.renewAfterSeconds * 1000 : null;
    // The new token is only good for new sockets, and the old socket ends with the old token.
    this.planned = { from: now(), by: now() + PATIENCE_MS };
  }

  private finish(reason: CloseReason): void {
    if (this.ended) return;
    this.close();
    this.events.onClosed(reason);
  }

  private send(message: object): void {
    if (!this.socket || this.socket.readyState !== 1) return;
    this.socket.send(JSON.stringify(message));
    this.lastSent = now();
  }

  private sendAudio = (pcm: Int16Array): void => {
    if (this.held) {
      this.held.push(pcm);
      if (this.held.length > MAX_HELD_PIECES) this.held.shift();
      return;
    }
    this.send(clientMessages.audio(pcm));
    this.meter.usage.audioInSeconds += pcm.length / INPUT_RATE;
  };

  // --- from Google ----------------------------------------------------------

  private receive(socket: LineSocket, message: ServerMessage): void {
    if (socket !== this.socket || this.ended) return;
    const { serverContent: content, toolCall, toolCallCancellation, sessionResumptionUpdate, goAway, usageMetadata } = message;

    if (content?.interrupted) this.cutOff();
    if (content?.inputTranscription?.text) this.heard(content.inputTranscription.text);
    // Text before sound: it belongs to what is about to be played.
    if (content?.outputTranscription?.text) this.said(content.outputTranscription.text);
    for (const part of content?.modelTurn?.parts ?? []) if (part.inlineData?.data) this.play(fromBase64(part.inlineData.data));
    for (const call of toolCall?.functionCalls ?? []) void this.useTool(socket, call);
    for (const id of toolCallCancellation?.ids ?? []) this.tools.delete(id);
    if (content?.turnComplete) this.answered();

    // Empty while an answer is running. Then the last one is better than none.
    if (sessionResumptionUpdate?.resumable && sessionResumptionUpdate.newHandle) this.handle = sessionResumptionUpdate.newHandle;
    if (usageMetadata) this.meter.add(usageMetadata);
    if (sessionResumptionUpdate || usageMetadata) this.events.onReport({ resumeHandle: this.handle ?? undefined, usage: this.meter.usage });

    if (goAway) this.planned ??= { from: now(), by: now() + Math.max(0, durationSeconds(goAway.timeLeft) - 10) * 1000 };
  }

  private play(pcm: Int16Array): void {
    this.answers();
    this.player.play(pcm);
    this.meter.usage.audioOutSeconds += pcm.length / OUTPUT_RATE;
    this.lastSound = now();
  }

  /** The tutor begins to answer. Keeps a place for the student's words, because their text may come later. */
  private answers(): void {
    if (this.answering) return;
    this.answering = true;
    if (this.unanswered && !this.student) this.openStudentTurn("");
    this.unanswered = false;
  }

  private answered(): void {
    this.answering = false;
    this.tutor = null;
    this.player.nextAnswer();
    this.passNotes();
  }

  private studentSpeaks = (): void => {
    this.lastSpeech = this.lastSound = now();
    this.nudged = false;
    // After an answer, new words are a new turn. Without one, it is still the same.
    if (!this.unanswered) this.student = null;
    this.unanswered = true;
  };

  private openStudentTurn(text: string): void {
    this.student = { role: "student", text };
    this.log.push(this.student);
    this.events.onTurn("student", text);
  }

  private heard(text: string): void {
    if (!this.student) return this.openStudentTurn(text.trimStart());
    this.student.text = `${this.student.text}${text}`.trimStart();
    this.events.onCorrection(this.student.text, "student");
  }

  private said(text: string): void {
    this.answers();
    if (!this.tutor) {
      const turn: Turn = { role: "tutor", text: text.trimStart() };
      this.tutor = { turn, pieces: [{ text: turn.text, at: this.player.received }] };
      this.log.push(turn);
      this.events.onTurn("tutor", turn.text);
      return;
    }
    // The first packet of an answer resets the clock of the loudspeaker.
    this.tutor.pieces.push({ text, at: this.player.received });
    this.tutor.turn.text += text;
    this.events.onCorrection(this.tutor.turn.text, "tutor");
  }

  /** The student interrupts, or something more important came up. Only what was heard stays. */
  private cutOff(): void {
    const heard = this.player.flush();
    if (this.tutor) {
      const spoken = this.tutor.pieces.filter(({ at }) => at < heard + TEXT_AHEAD_SECONDS).map(({ text }) => text);
      if (spoken.length < this.tutor.pieces.length || spoken.length === 0) {
        this.tutor.turn.text = `${spoken.join("").trimEnd()} …`.trimStart();
        this.events.onCorrection(this.tutor.turn.text, "tutor");
      }
    }
    this.answering = false;
    this.tutor = null;
  }

  private async useTool(socket: LineSocket, call: FunctionCall): Promise<void> {
    if (call.name === "end_call") {
      this.leavingSince = now();
      return;
    }
    this.tools.set(call.id, call);
    const answer = await Promise.race([
      this.input.callTool(call.name, call.args ?? {}).then(
        (result) => {
          this.events.onTool(call.name);
          return result;
        },
        () => null,
      ),
      wait(TOOL_TIMEOUT_MS).then(() => null),
    ]);
    // Withdrawn because the student interrupted, or asked on a connection that no longer exists.
    if (!this.tools.delete(call.id) || socket !== this.socket) return;
    this.send(clientMessages.toolResponse(call, answer ?? { error: "This didn't work. Carry on without it." }));
  }

  // --- clock ----------------------------------------------------------------

  private get quiet(): boolean {
    return !this.answering && !this.player.busy && !this.gate.open && this.tools.size === 0;
  }

  private passNotes(): void {
    if (this.notes.length === 0 || !this.quiet || this.held) return;
    this.send(clientMessages.text(this.notes.splice(0), false));
  }

  private tick = (): void => {
    const time = now();
    if (!this.quiet) this.lastSound = time;

    if (this.leavingSince !== null) {
      const since = time - this.leavingSince;
      if ((this.quiet && since > LAST_WORDS_MS.least) || since > LAST_WORDS_MS.most) this.finish("goodbye");
      return;
    }
    if (this.held) return;
    if (this.renewAt !== null && time >= this.renewAt) void this.renew();
    if (this.planned && ((this.quiet && this.handle && time >= this.planned.from) || time >= this.planned.by)) {
      void this.move();
      return;
    }
    if (time - this.lastSent > KEEP_ALIVE_MS) {
      this.send(clientMessages.audio(new Int16Array(INPUT_RATE / 10)));
      this.send(clientMessages.audioPause());
    }
    if (time - Math.max(this.lastSpeech, this.player.busy ? time : 0) > GIVE_UP_AFTER_MS) return this.finish("hung_up");
    if (!this.quiet) return;

    if (time - this.lastRecap > RECAP_EVERY_MS) {
      this.lastRecap = time;
      const recap = this.recap();
      if (recap) this.notes.push(recapCue(recap));
    }
    this.passNotes();
    if (!this.nudged && !this.muted && time - this.lastSound > NUDGE_AFTER_MS) {
      this.nudged = true;
      this.prompt(cues.silence);
    }
  };

  /** The end of the conversation in writing, long answers shortened. */
  private recap(): string {
    const lines: string[] = [];
    let length = 0;
    for (const { role, text } of this.log.toReversed()) {
      const line = `${role === "student" ? "Student" : "You"}: ${text.length > 240 ? `${text.slice(0, 240)} …` : text}`;
      length += line.length + 1;
      if (length > RECAP_CHARACTERS) break;
      if (text) lines.unshift(line);
    }
    return lines.join("\n");
  }
}
