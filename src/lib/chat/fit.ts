import type { ModelMessage } from "ai";

import { estimateTokens } from "../documents/chunk";

const PHOTO_TOKENS = 2048;

function size(message: ModelMessage): number {
  if (typeof message.content === "string") return estimateTokens(message.content);
  return message.content.reduce((sum, part) => sum + (part.type === "file" ? PHOTO_TOKENS : part.type === "text" ? estimateTokens(part.text) : 0), 0);
}

/**
 * Leaves out the oldest messages until the rest fits. The newest one always
 * stays, and a conversation has to start with the student.
 */
export function fitMessages(messages: ModelMessage[], tokens: number): ModelMessage[] {
  let start = messages.length - 1;
  let used = size(messages[start]);
  while (start > 0 && used + size(messages[start - 1]) <= tokens) used += size(messages[(start -= 1)]);
  while (start < messages.length - 1 && messages[start].role !== "user") start += 1;
  return messages.slice(start);
}
