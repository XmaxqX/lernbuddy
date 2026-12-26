import type { LearningMode } from "../../tutor/modes";
import { cues, isCue, modeCue } from "../cues";
import { type CallState, type CallTurn, type EndReason, isOpen, type VoiceConnection } from "../types";
import type { CallApi, ConnectionReport } from "./api";
import type { CloseReason, TransportEvents, VoiceTransport } from "./transport";

export type CallPhase =
  | "connecting"
  | "live"
  /** The time is up and the tutor says its last words. */
  | "goodbye"
  /** Connection lost: the clock stands still, the student can come back. */
  | "interrupted"
  | "reconnecting"
  /** Hanging up and settling the credit. */
  | "ending"
  | "over";

export interface CallSnapshot {
  phase: CallPhase;
  /** Mounted transports live exactly as long as this stays the same. */
  connection: VoiceConnection | null;
  turns: CallTurn[];
  mode: LearningMode;
  remainingSeconds: number;
  /** While interrupted: time left to come back. */
  resumeSeconds: number | null;
  tutorSpeaking: boolean;
  /** The last reconnect didn't work. */
  reconnectFailed: boolean;
  /** The call goes on in another tab or on another device. */
  elsewhere: boolean;
  /** Counts plans the tutor saved, so the screen can mention each one. */
  plansSaved: number;
}

interface ControllerInput {
  state: CallState;
  /** Missing after a page reload: then the student has to tap to continue. */
  connection: VoiceConnection | null;
  turns: CallTurn[];
  api: CallApi;
  isOnline?: () => boolean;
}

const TICK_MS = 500;
const BEAT_MS = 15_000;
const FIVE_MINUTES = 300;
const TWO_MINUTES = 120;
const CONNECT_TIMEOUT_MS = 45_000;
/** If the tutor hasn't mentioned the time by then, it is asked to. */
const NUDGE_AFTER_MS = { fiveMinutes: 20_000, wrapUp: 12_000 };
const GOODBYE_MAX_MS = 35_000;
const GOODBYE_PAUSE_MS = 2500;
/** After a last question, the student gets a moment to answer. */
const GOODBYE_QUESTION_PAUSE_MS = 8000;
const AUTO_RECONNECTS = 2;
const GRACE_SECONDS = 600;

const now = () => performance.now();

/**
 * Runs one call in the browser: clock, heartbeats, time warnings, goodbye,
 * reconnecting. It has no idea who provides the voice, and it never decides
 * about credits: the server does, and this follows what the server says.
 */
export class CallController {
  private snapshot: CallSnapshot;
  private readonly listeners = new Set<() => void>();
  private readonly api: CallApi;
  private readonly isOnline: () => boolean;

  private transport: VoiceTransport | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  /** Remaining seconds at a point in time. Runs down only while connected. */
  private clock: { seconds: number; at: number };
  private resume: { seconds: number; at: number } | null = null;
  private nextSeq = 0;
  private readonly unsent = new Map<number, CallTurn>();
  /** The latest report of a connection. */
  private report: (ConnectionReport & { conversationId: string }) | null = null;
  private lastBeat = 0;
  private connectingSince = 0;
  /** This call has been connected at least once. */
  private wasLive: boolean;
  private lastTutorTurn = 0;
  private lastSpeakingChange = 0;
  private told = { fiveMinutes: false, wrapUp: false };
  private nudge: { text: string; at: number; since: number } | null = null;
  private goodbye: { until: number; spoke: boolean } | null = null;
  private retry = { left: AUTO_RECONNECTS, at: 0 };
  /** Goes up with every change here, so an older answer can't undo it. */
  private modeVersion = 0;

  constructor({ state, connection, turns, api, isOnline = () => navigator.onLine !== false }: ControllerInput) {
    this.api = api;
    this.isOnline = isOnline;
    this.wasLive = state.status !== "reserved";
    this.clock = { seconds: state.remainingSeconds, at: now() };
    this.retry.left = 0; // without a connection the student decides
    if (!connection) this.resume = { seconds: state.resumeSeconds ?? GRACE_SECONDS, at: now() };
    this.snapshot = {
      phase: connection ? "connecting" : "interrupted",
      connection,
      turns,
      mode: state.mode,
      remainingSeconds: state.remainingSeconds,
      resumeSeconds: this.resume ? Math.ceil(this.resume.seconds) : null,
      tutorSpeaking: false,
      reconnectFailed: false,
      elsewhere: false,
      plansSaved: 0,
    };
    if (connection) this.nextSeq = connection.firstSeq;
  }

  getSnapshot = (): CallSnapshot => this.snapshot;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  start = (): void => {
    if (this.timer) return;
    this.connectingSince = now();
    this.timer = setInterval(this.tick, TICK_MS);
  };

  /** The page closes or the student navigates away. The call can be continued for ten minutes. */
  leave = (): void => {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    const { connection, phase } = this.snapshot;
    if (this.transport && connection && (phase === "live" || phase === "goodbye")) {
      this.api.leave({ ...this.reportOf(connection), event: "close", conversationId: connection.conversationId, turns: [...this.unsent.values()] });
    }
    this.transport = null;
  };

  /** Callbacks for the transport of one connection. Late ones from an older connection are ignored. */
  eventsFor = (connection: VoiceConnection): TransportEvents => {
    const current =
      <T extends unknown[]>(run: (...args: T) => void) =>
      (...args: T) => {
        if (this.snapshot.connection?.conversationId === connection.conversationId) run(...args);
      };
    return {
      onOpen: current(this.opened),
      onClosed: current(this.closed),
      onFailed: current(this.failed),
      onTurn: current(this.turn),
      onCorrection: current(this.correct),
      onSpeaking: current(this.speaking),
      onTool: current(this.tool),
      onReport: current((report) => {
        this.report = { ...report, conversationId: connection.conversationId };
      }),
      renew: async () => {
        if (this.snapshot.connection !== connection) return null;
        const answer = await this.api.renew(connection.conversationId);
        return answer.ok ? { token: answer.token, renewAfterSeconds: answer.renewAfterSeconds } : null;
      },
    };
  };

  levels = (): { student: number; tutor: number } => this.transport?.levels() ?? { student: 0, tutor: 0 };

  // --- what the student does ------------------------------------------------

  hangUp = (): void => void this.finish("student_ended");

  setMode = (mode: LearningMode): void => {
    if (mode === this.snapshot.mode) return;
    this.update({ mode });
    this.transport?.inform(modeCue(mode));
    this.transport?.prompt(cues.startMode);
    this.modeVersion += 1;
    void this.api.setMode(mode).finally(() => (this.modeVersion += 1));
  };

  reconnect = async (): Promise<void> => {
    if (this.snapshot.phase !== "interrupted") return;
    this.update({ phase: "reconnecting", reconnectFailed: false });
    const sent = [...this.unsent.values()];
    const answer = await this.api.reconnect(sent);
    if (this.getSnapshot().phase !== "reconnecting") return; // hung up in the meantime
    if (answer.ok) {
      this.markSent(sent);
      const { state, connection } = answer;
      this.nextSeq = connection.firstSeq;
      this.clock = { seconds: state.remainingSeconds, at: now() };
      this.connectingSince = now();
      this.update({ phase: "connecting", connection, resumeSeconds: null, remainingSeconds: state.remainingSeconds, mode: state.mode });
      return;
    }
    if (answer.error === "callOver" || answer.error === "notFound") {
      this.update({ phase: "over" });
      return;
    }
    // The provider hasn't noticed the drop yet. That takes a few seconds.
    if (answer.error === "stillConnected") this.retry = { left: Math.max(this.retry.left, 1), at: now() + 4000 };
    else this.retry.at = now() + 5000;
    this.update({ phase: "interrupted", reconnectFailed: true });
  };

  /** The browser is back online: worth another try without asking. */
  online = (): void => {
    if (this.snapshot.phase === "interrupted" && this.wasLive && this.lastBeat > 0) this.retry = { left: AUTO_RECONNECTS, at: now() + 500 };
  };

  // --- what the transport reports -------------------------------------------

  private opened = (transport: VoiceTransport): void => {
    this.transport = transport;
    this.wasLive = true;
    this.clock.at = now();
    this.lastTutorTurn = now();
    this.retry = { left: AUTO_RECONNECTS, at: 0 };
    if (this.clock.seconds <= FIVE_MINUTES) this.told.fiveMinutes = true;
    this.update({ phase: "live", reconnectFailed: false });
    void this.beat("open");
  };

  private closed = (reason: CloseReason): void => {
    this.transport = null;
    const { phase } = this.snapshot;
    if (phase === "goodbye") return void this.finish("time_limit");
    if (phase !== "live") return;
    if (reason === "goodbye") return void this.finish("tutor_ended");
    this.interrupt(reason === "lost");
  };

  private failed = (): void => {
    this.transport = null;
    if (!this.wasLive) return void this.finish("connection_failure");
    // Came back within the ten minutes, but the line didn't open.
    this.resume ??= { seconds: GRACE_SECONDS, at: now() };
    this.retry.at = now() + 5000;
    this.update({ phase: "interrupted", connection: null, reconnectFailed: true });
  };

  private interrupt(retryAlone: boolean): void {
    this.freeze();
    this.resume = { seconds: GRACE_SECONDS, at: now() };
    this.retry = { left: retryAlone ? AUTO_RECONNECTS : 0, at: now() + 1000 };
    const beat = this.beat("close");
    this.nudge = null;
    this.update({ phase: "interrupted", connection: null, tutorSpeaking: false, resumeSeconds: GRACE_SECONDS });
    void beat;
  }

  private turn = (role: "student" | "tutor", text: string): void => {
    if (isCue(text) || (role === "tutor" && !text.trim())) return;
    const turn = { seq: this.nextSeq, role, text: text.trim() };
    this.nextSeq += 1;
    // Without words yet, it only keeps its place in the order.
    if (turn.text) this.unsent.set(turn.seq, turn);
    if (role === "tutor") this.lastTutorTurn = now();
    this.update({ turns: [...this.snapshot.turns, turn] });
  };

  private correct = (text: string, role: "student" | "tutor" = "tutor"): void => {
    const last = this.snapshot.turns.findLast((turn) => turn.role === role);
    if (!last) return;
    const turn = { ...last, text: text.trim() || "…" };
    this.unsent.set(turn.seq, turn);
    this.update({ turns: this.snapshot.turns.map((item) => (item.seq === turn.seq ? turn : item)) });
  };

  private speaking = (tutorSpeaking: boolean): void => {
    this.lastSpeakingChange = now();
    if (tutorSpeaking && this.goodbye) this.goodbye.spoke = true;
    this.update({ tutorSpeaking });
  };

  private tool = (name: string): void => {
    if (name === "switch_mode") void this.beat("beat"); // the answer has the new mode
    if (name === "save_plan") this.update({ plansSaved: this.snapshot.plansSaved + 1 });
  };

  // --- clock ----------------------------------------------------------------

  private remaining(): number {
    return this.clock.seconds - (now() - this.clock.at) / 1000;
  }

  private freeze(): void {
    this.clock = { seconds: Math.max(0, this.remaining()), at: now() };
  }

  private tick = (): void => {
    const time = now();
    switch (this.snapshot.phase) {
      case "connecting":
        if (time - this.connectingSince > CONNECT_TIMEOUT_MS) this.failed();
        return;
      case "live":
        this.tickLive(time);
        return;
      case "goodbye":
        if (this.goodbye && this.saidGoodbye(this.goodbye, time)) void this.finish("time_limit");
        return;
      case "interrupted":
        this.tickInterrupted(time);
        return;
      default:
        return;
    }
  };

  private tickLive(time: number): void {
    const remaining = this.remaining();
    this.update({ remainingSeconds: Math.max(0, Math.ceil(remaining)) });
    if (remaining <= 0) return this.sayGoodbye();
    if (remaining <= TWO_MINUTES && !this.told.wrapUp) {
      this.told = { fiveMinutes: true, wrapUp: true };
      this.tell(cues.wrapUp, cues.wrapUp, NUDGE_AFTER_MS.wrapUp);
    } else if (remaining <= FIVE_MINUTES && !this.told.fiveMinutes) {
      this.told.fiveMinutes = true;
      this.tell(cues.fiveMinutes, cues.fiveMinutesNow, NUDGE_AFTER_MS.fiveMinutes);
    }
    if (this.nudge) {
      if (this.lastTutorTurn > this.nudge.since) this.nudge = null;
      else if (time > this.nudge.at) {
        this.transport?.prompt(this.nudge.text);
        this.nudge = null;
      }
    }
    if (time - this.lastBeat >= BEAT_MS) void this.beat("beat");
  }

  /** Quietly at first. If the tutor stays silent, it is asked to speak up. */
  private tell(info: string, spoken: string, waitMs: number): void {
    this.transport?.inform(info);
    this.nudge = { text: spoken, at: now() + waitMs, since: now() };
  }

  private sayGoodbye(): void {
    this.nudge = null;
    this.goodbye = { until: now() + GOODBYE_MAX_MS, spoke: false };
    this.clock = { seconds: 0, at: now() };
    this.update({ phase: "goodbye", remainingSeconds: 0 });
    this.transport?.prompt(cues.timeUp);
    void this.beat("beat"); // the server closes the call and settles the credit
  }

  private saidGoodbye(goodbye: { until: number; spoke: boolean }, time: number): boolean {
    if (time > goodbye.until) return true;
    if (!goodbye.spoke || this.snapshot.tutorSpeaking) return false;
    const asked = this.snapshot.turns.findLast((turn) => turn.role === "tutor")?.text.trimEnd().endsWith("?");
    return time - this.lastSpeakingChange > (asked ? GOODBYE_QUESTION_PAUSE_MS : GOODBYE_PAUSE_MS);
  }

  private tickInterrupted(time: number): void {
    const left = this.resume ? this.resume.seconds - (time - this.resume.at) / 1000 : 0;
    if (left <= 0) return void this.finish("grace_expired");
    this.update({ resumeSeconds: Math.ceil(left) });
    if (this.retry.left > 0 && time >= this.retry.at && this.isOnline()) {
      this.retry.left -= 1;
      void this.reconnect();
    }
  }

  // --- server ---------------------------------------------------------------

  private async beat(event: "open" | "beat" | "close"): Promise<void> {
    const { connection } = this.snapshot;
    if (!connection) return;
    this.lastBeat = now();
    const sent = [...this.unsent.values()];
    const { modeVersion } = this;
    const answer = await this.api.beat({ ...this.reportOf(connection), event, conversationId: connection.conversationId, turns: sent });
    if (answer.ok) {
      this.markSent(sent);
      this.follow(answer.state, connection, modeVersion === this.modeVersion);
      return;
    }
    // Without internet we just carry on: the next heartbeat covers the time in between.
    if (this.snapshot.connection !== connection) return;
    if (answer.error === "superseded") this.update({ phase: "over", connection: null, elsewhere: true });
    if (answer.error === "notFound" || answer.error === "unauthorized") this.update({ phase: "over", connection: null });
  }

  /** The server is right about time, mode and whether the call is still open. */
  private follow(state: CallState, connection: VoiceConnection, modeIsCurrent: boolean): void {
    const { phase } = this.snapshot;
    if (phase === "interrupted") {
      if (!isOpen(state.status)) this.update({ phase: "over" });
      else if (state.resumeSeconds !== null) this.resume = { seconds: state.resumeSeconds, at: now() };
      this.clock = { seconds: state.remainingSeconds, at: now() };
      this.update({ remainingSeconds: state.remainingSeconds });
      return;
    }
    if (this.snapshot.connection !== connection || phase !== "live") return;
    if (!isOpen(state.status)) {
      if (state.endReason === "time_limit") this.sayGoodbye();
      else this.update({ phase: "over", connection: null });
      return;
    }
    this.clock = { seconds: state.remainingSeconds, at: now() };
    if (modeIsCurrent) this.update({ mode: state.mode });
  }

  private reportOf({ conversationId }: VoiceConnection): ConnectionReport {
    if (this.report?.conversationId !== conversationId) return {};
    const { resumeHandle, usage } = this.report;
    return { resumeHandle, usage };
  }

  private markSent(sent: CallTurn[]): void {
    for (const turn of sent) if (this.unsent.get(turn.seq) === turn) this.unsent.delete(turn.seq);
  }

  private async finish(reason: EndReason): Promise<void> {
    if (this.snapshot.phase === "ending" || this.snapshot.phase === "over") return;
    this.freeze();
    this.transport = null;
    // Dropping the connection unmounts the transport, and that hangs up.
    this.update({ phase: "ending", connection: null, tutorSpeaking: false });
    for (const wait of [0, 1500, 4000]) {
      if (wait) await new Promise((resolve) => setTimeout(resolve, wait));
      const answer = await this.api.end(reason, [...this.unsent.values()], this.report ?? undefined);
      // Any answer will do. Without one, the server closes the call by itself later.
      if (answer.ok || answer.error !== "network") break;
    }
    this.update({ phase: "over" });
  }

  private update(change: Partial<CallSnapshot>): void {
    const keys = Object.keys(change) as (keyof CallSnapshot)[];
    if (keys.every((key) => Object.is(this.snapshot[key], change[key]))) return;
    this.snapshot = { ...this.snapshot, ...change };
    for (const listener of this.listeners) listener();
  }
}
