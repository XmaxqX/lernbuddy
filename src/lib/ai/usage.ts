import "server-only";

import { log } from "../log";
import { createAdminClient } from "../supabase/admin";
import { estimateTokenCost } from "./models";

export interface UsageEvent {
  userId: string;
  kind: "chat" | "notes" | "ocr" | "summary" | "embedding" | "voice";
  provider: string;
  model?: string;
  refId?: string;
  inputTokens?: number;
  outputTokens?: number;
  voiceSeconds?: number;
  /** For providers that report money instead of tokens. */
  costUsd?: number;
}

/** For the margin overview. Never fails the request it belongs to. */
export async function recordUsage(event: UsageEvent) {
  const inputTokens = event.inputTokens ?? 0;
  const outputTokens = event.outputTokens ?? 0;
  const { error } = await createAdminClient()
    .from("usage_events")
    .insert({
      user_id: event.userId,
      kind: event.kind,
      provider: event.provider,
      model: event.model,
      ref_id: event.refId,
      input_tokens: inputTokens,
      output_tokens: outputTokens,
      voice_seconds: Math.round(event.voiceSeconds ?? 0),
      est_cost_usd: event.costUsd ?? (event.model ? estimateTokenCost(event.model, inputTokens, outputTokens) : 0),
    });
  if (error) log.warn("usage.record_failed", { kind: event.kind, error: new Error(error.message) });
}
