"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import type { ChatAttachment, ChatEvent, ChatMessage, QuizScore } from "@/lib/chat/types";
import type { LearningMode } from "@/lib/tutor/modes";

type Refusal = "failed" | "limit" | "tooFast" | "human" | "busy";
export type ChatStatus = "idle" | "waiting" | "streaming" | Refusal;

interface UseChatInput {
  threadId: string;
  initialMessages: ChatMessage[];
  initialScore: QuizScore;
  now: number;
  /** Proof that a person is typing. Null once the server doesn't need it any more. */
  takeHumanToken?: () => Promise<string | null>;
}

interface Question {
  id: string;
  text: string;
  attachments: ChatAttachment[];
  mode: LearningMode;
  answerSeconds: number | null;
}

const RECENT_MS = 150_000;
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Sends questions, reads the streamed answer and catches up after dropped connections. */
export function useChat({ threadId, initialMessages, initialScore, now, takeHumanToken }: UseChatInput) {
  const last = initialMessages.at(-1);
  const unanswered = last?.role === "student" ? last : null;
  const [messages, setMessages] = useState(initialMessages);
  const [draft, setDraft] = useState("");
  const [score, setScore] = useState(initialScore);
  // Reloaded while the tutor was still writing? Then the answer is probably on its way.
  const [status, setStatus] = useState<ChatStatus>(() =>
    !unanswered ? "idle" : now - Date.parse(unanswered.createdAt) < RECENT_MS ? "waiting" : "failed",
  );
  const run = useRef(0);
  const abort = useRef<AbortController | null>(null);
  const askedBefore = useRef(false);

  /** The server finishes answers even without us. Look whether this one is there. */
  const catchUp = useCallback(
    async (token: number, questionId: string, isAnswered: (messages: ChatMessage[]) => boolean, attempts: number) => {
      for (let i = 0; i < attempts; i += 1) {
        const response = await fetch(`/api/chat/${threadId}`).catch(() => null);
        if (run.current !== token) return true;
        if (response?.ok) {
          const body = (await response.json()) as { messages: ChatMessage[]; score: QuizScore };
          if (isAnswered(body.messages)) {
            setMessages(body.messages);
            setScore(body.score);
            setDraft("");
            setStatus("idle");
            return true;
          }
          // The question never got there, so no answer is coming.
          if (!body.messages.some((message) => message.id === questionId)) return false;
        }
        await wait(2500);
      }
      return false;
    },
    [threadId],
  );

  useEffect(() => {
    if (!unanswered || status !== "waiting" || run.current !== 0) return;
    const token = (run.current = 1);
    void catchUp(token, unanswered.id, (list) => list.at(-1)?.role === "tutor", 24).then((found) => {
      if (!found && run.current === token) setStatus("failed");
    });
    // Only on arrival; later questions go through ask().
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => () => abort.current?.abort(), []);

  const ask = useCallback(
    async (question: Question) => {
      const token = ++run.current;
      const answerId = crypto.randomUUID();
      const controller = new AbortController();
      abort.current = controller;
      setDraft("");
      setStatus("waiting");

      let failure: Refusal | "connection" | null = null;
      let finished = false;
      try {
        const humanToken = askedBefore.current ? null : ((await takeHumanToken?.()) ?? null);
        if (run.current !== token) return;
        const response = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            threadId,
            questionId: question.id,
            answerId,
            text: question.text,
            attachments: question.attachments.map(({ path, name }) => ({ path, name })),
            mode: question.mode,
            answerSeconds: question.answerSeconds,
            humanToken,
          }),
        });
        if (!response.ok || !response.body) {
          const { error } = (await response.json().catch(() => ({}))) as { error?: string };
          failure = error === "limit" || error === "tooFast" || error === "human" ? error : "failed";
        } else {
          askedBefore.current = true;
          for await (const event of readEvents(response.body)) {
            if (run.current !== token) return;
            if (event.type === "text") {
              setStatus("streaming");
              setDraft((text) => text + event.delta);
            } else if (event.type === "score") {
              setScore(event.score);
            } else if (event.type === "done") {
              finished = true;
              setMessages((list) => [...list, event.message]);
              setDraft("");
              setStatus("idle");
            } else {
              failure = event.code;
            }
          }
          if (!finished && !failure) failure = "connection";
        }
      } catch {
        if (controller.signal.aborted) return;
        failure = "connection";
      }

      if (!failure || run.current !== token) return;
      if (failure === "connection") {
        setStatus("waiting");
        if (await catchUp(token, question.id, (list) => list.some((message) => message.id === answerId), 20)) return;
        failure = "failed";
      }
      setDraft("");
      setStatus(failure);
    },
    [catchUp, takeHumanToken, threadId],
  );

  const send = useCallback(
    (text: string, attachments: ChatAttachment[], mode: LearningMode, answerSeconds: number | null) => {
      const id = crypto.randomUUID();
      setMessages((list) => [
        ...list,
        { id, role: "student", content: text, mode, attachments, citations: [], createdAt: new Date().toISOString() },
      ]);
      void ask({ id, text, attachments, mode, answerSeconds });
    },
    [ask],
  );

  const retry = useCallback(
    (mode: LearningMode) => {
      const question = messages.at(-1);
      if (question?.role !== "student") return;
      void ask({ id: question.id, text: question.content, attachments: question.attachments, mode, answerSeconds: null });
    },
    [ask, messages],
  );

  /** Stops showing the answer. What is already there stays readable. */
  const stop = useCallback(() => {
    run.current += 1;
    abort.current?.abort();
    setMessages((list) => {
      const text = draft.trim();
      if (!text) return list;
      const mode = list.at(-1)?.mode ?? "socratic";
      return [
        ...list,
        { id: crypto.randomUUID(), role: "tutor", content: `${text} …`, mode, attachments: [], citations: [], createdAt: new Date().toISOString() },
      ];
    });
    setDraft("");
    setStatus("idle");
  }, [draft]);

  return { messages, draft, status, score, send, retry, stop };
}

async function* readEvents(body: ReadableStream<Uint8Array>): AsyncGenerator<ChatEvent> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) if (line) yield JSON.parse(line) as ChatEvent;
  }
  if (buffer.trim()) yield JSON.parse(buffer) as ChatEvent;
}
