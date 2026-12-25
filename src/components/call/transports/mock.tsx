"use client";

import { useEffect, useRef } from "react";

import { cues } from "@/lib/voice/cues";
import type { TransportEvents, VoiceTransport } from "@/lib/voice/client/transport";
import type { VoiceConnection } from "@/lib/voice/types";

import type { TransportProps } from "./types";

/**
 * A scripted call for development: no account, no microphone, no costs. The
 * browser reads the tutor's lines aloud if it has a voice for the language.
 * In the console, `lernbuddyCall.drop()`, `.silence()` and `.goodbye()` end it
 * the way a real call can end.
 */
export default function MockTransport({ connection, muted, events }: TransportProps) {
  const line = useRef<MockLine | null>(null);

  useEffect(() => {
    const current = new MockLine(connection, events);
    line.current = current;
    const timer = setTimeout(() => current.open(), 900);
    return () => {
      clearTimeout(timer);
      current.close();
      line.current = null;
    };
  }, [connection, events]);

  useEffect(() => {
    if (line.current) line.current.muted = muted;
  }, [muted]);

  return null;
}

const SCRIPT = {
  de: {
    student: [
      "Ich verstehe nicht, warum minus mal minus plus ergibt.",
      "Minus sechs Euro.",
      "Dann habe ich sechs Euro mehr. Also plus sechs?",
      "Minus zwanzig. Nein, warte, plus zwanzig.",
      "Weil zweimal das Vorzeichen umgedreht wird.",
    ],
    tutor: [
      "Gute Frage! Stell dir vor, du hast drei Schulden von je zwei Euro. Wie viel Geld ist das?",
      "Genau. Und wenn dir jemand diese drei Schulden wegnimmt, was passiert dann mit deinem Geld?",
      "Richtig, und du hast es selbst herausgefunden. Was ist dann minus vier mal minus fünf?",
      "Ja, plus zwanzig. Gut, dass du nochmal nachgedacht hast. Warum ist es plus?",
      "Sehr gut erklärt. Nehmen wir noch eins: minus drei mal minus sieben.",
    ],
    mode: "Alles klar, wir machen es ab jetzt anders. Los geht's mit der ersten Aufgabe: Was ist minus zwei mal minus neun?",
    fiveMinutes: "Kurz zur Zeit: Wir haben noch fünf Minuten.",
    wrapUp: "Wir haben noch zwei Minuten. Heute hast du verstanden, warum minus mal minus plus ergibt. Was willst du als Nächstes lernen?",
    goodbye: "Die Zeit ist um. Du hast heute negative Zahlen multipliziert. Üb morgen drei Aufgaben dazu. Bis bald!",
  },
  en: {
    student: [
      "I don't get why minus times minus is plus.",
      "Minus six euros.",
      "Then I have six euros more. So plus six?",
      "Minus twenty. No, wait, plus twenty.",
      "Because the sign gets flipped twice.",
    ],
    tutor: [
      "Good question! Imagine you have three debts of two euros each. How much money is that?",
      "Exactly. And if someone takes those three debts away, what happens to your money?",
      "Right, and you worked it out yourself. So what is minus four times minus five?",
      "Yes, plus twenty. Good that you thought again. Why is it plus?",
      "Very well explained. Let's do one more: minus three times minus seven.",
    ],
    mode: "All right, let's do it differently from now on. First task: what is minus two times minus nine?",
    fiveMinutes: "Quick note on time: we have five minutes left.",
    wrapUp: "We have two minutes left. Today you understood why minus times minus is plus. What do you want to learn next?",
    goodbye: "Time's up. Today you multiplied negative numbers. Practise three more tomorrow. See you soon!",
  },
} as const;

class MockLine implements VoiceTransport {
  muted = false;
  private readonly script;
  private step = 0;
  private speaker: "student" | "tutor" | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  /** What the tutor should work into its next reply. */
  private pending: string | null = null;
  private closed = false;

  constructor(
    private readonly connection: VoiceConnection,
    private readonly events: TransportEvents,
  ) {
    this.script = SCRIPT[connection.language];
  }

  open() {
    this.events.onOpen(this);
    (window as { lernbuddyCall?: unknown }).lernbuddyCall = {
      drop: () => this.end("lost"),
      silence: () => this.end("hung_up"),
      goodbye: () => this.end("goodbye"),
      turn: (role: "student" | "tutor", text: string) => this.events.onTurn(role, text),
    };
    this.say(String(this.connection.variables.greeting ?? ""));
  }

  close() {
    this.closed = true;
    clearTimeout(this.timer);
    window.speechSynthesis?.cancel();
  }

  inform = (text: string) => {
    if (text === cues.fiveMinutes) this.pending = this.script.fiveMinutes;
    if (text === cues.wrapUp) this.pending = this.script.wrapUp;
  };

  prompt = (text: string) => {
    this.pending = null;
    if (text === cues.startMode) this.say(this.script.mode);
    else if (text === cues.fiveMinutesNow) this.say(this.script.fiveMinutes);
    else if (text === cues.wrapUp) this.say(this.script.wrapUp);
    else if (text === cues.timeUp) this.say(this.script.goodbye, false);
  };

  levels = () => {
    const loud = 0.35 + 0.35 * Math.abs(Math.sin(performance.now() / 170)) + 0.2 * Math.random();
    return { tutor: this.speaker === "tutor" ? loud : 0, student: this.speaker === "student" && !this.muted ? loud : 0 };
  };

  private end(reason: "lost" | "hung_up" | "goodbye") {
    this.close();
    this.events.onClosed(reason);
  }

  private say(text: string, goOn = true) {
    clearTimeout(this.timer);
    if (this.closed || !text) return;
    this.speaker = "tutor";
    this.events.onTurn("tutor", text);
    this.events.onSpeaking(true);
    this.readAloud(text);
    this.timer = setTimeout(() => {
      this.speaker = null;
      this.events.onSpeaking(false);
      if (goOn) this.timer = setTimeout(this.listen, 1800);
    }, 1000 + text.length * 58);
  }

  private listen = () => {
    if (this.muted) {
      this.timer = setTimeout(this.listen, 1000);
      return;
    }
    const text = this.script.student[this.step % this.script.student.length];
    this.speaker = "student";
    this.timer = setTimeout(() => {
      this.speaker = null;
      this.events.onTurn("student", text);
      this.timer = setTimeout(() => {
        const reply = this.pending ?? this.script.tutor[this.step % this.script.tutor.length];
        this.pending = null;
        this.step += 1;
        this.say(reply);
      }, 900);
    }, 800 + text.length * 60);
  };

  private readAloud(text: string) {
    const synthesis = window.speechSynthesis;
    if (!synthesis?.getVoices().some((voice) => voice.lang.startsWith(this.connection.language))) return;
    synthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = this.connection.language === "de" ? "de-DE" : "en-GB";
    synthesis.speak(utterance);
  }
}
