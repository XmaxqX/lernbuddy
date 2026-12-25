import type { ChatAttachment } from "@/lib/chat/types";

/** A question typed on the start page, waiting for the chat page to open. */
export interface PendingQuestion {
  text: string;
  attachments: ChatAttachment[];
}

const pending = new Map<string, PendingQuestion>();

export function handOver(threadId: string, question: PendingQuestion) {
  pending.set(threadId, question);
}

export function takeOver(threadId: string): PendingQuestion | null {
  const question = pending.get(threadId) ?? null;
  pending.delete(threadId);
  return question;
}
