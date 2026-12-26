import "server-only";

import { serverEnv } from "../env";
import { log } from "../log";
import { createAdminClient } from "../supabase/admin";
import { estimateTokenCost, isFreePlan } from "./models";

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

interface Step {
  usage: { inputTokens?: number; outputTokens?: number };
  response: { modelId: string };
}

/** Which model answered. The free router names it "provider:model". */
export function answeredBy(modelId: string, ai: { provider: string; id: string }): { provider: string; model: string } {
  const route = /^([a-z]+):(.+)$/.exec(modelId);
  return route ? { provider: route[1], model: route[2] } : { provider: ai.provider, model: ai.id };
}

/** One row per model that took part: the free router may answer every step with another one. */
export async function recordAnswer(
  event: Pick<UsageEvent, "userId" | "kind" | "refId">,
  ai: { provider: string; id: string },
  steps: readonly Step[],
) {
  const rows = new Map<string, UsageEvent>();
  for (const { usage, response } of steps) {
    const { provider, model } = answeredBy(response.modelId, ai);
    const row = rows.get(`${provider}:${model}`) ?? { ...event, provider, model, inputTokens: 0, outputTokens: 0 };
    row.inputTokens = (row.inputTokens ?? 0) + (usage.inputTokens ?? 0);
    row.outputTokens = (row.outputTokens ?? 0) + (usage.outputTokens ?? 0);
    if (isFreePlan(provider, serverEnv())) row.costUsd = 0;
    rows.set(`${provider}:${model}`, row);
  }
  await Promise.all([...rows.values()].map(recordUsage));
}

let spent: { at: number; day: string; usd: number } | undefined;

/** What the text AI has cost since midnight UTC. Looked up at most twice a minute. */
export async function spentToday(): Promise<number> {
  const day = new Date().toISOString().slice(0, 10);
  if (spent && spent.day === day && Date.now() - spent.at < 30_000) return spent.usd;
  const { data, error } = await createAdminClient().rpc("usage_spent_since", { p_since: `${day}T00:00:00Z` });
  if (error) throw new Error(error.message);
  spent = { at: Date.now(), day, usd: Number(data) };
  return spent.usd;
}
