/**
 * Creates or updates the Lernbuddy voice agent in your ElevenLabs account:
 * prompt, tools, turn-taking, privacy settings and the post-call webhook.
 * Safe to run again; run it after every change to src/lib/voice/agent.ts.
 *
 *   npm run voice:setup
 *   npm run voice:setup -- --url https://example.trycloudflare.com   another public address
 *   npm run voice:setup -- --voice <voice id>                        another voice
 *   npm run voice:setup -- --dry-run                                 only show what would be sent
 */
import { existsSync } from "node:fs";
import { parseArgs } from "node:util";

import { AGENT_TOOLS, agentRequest, toolRequest } from "../src/lib/voice/agent";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const { values: args } = parseArgs({
  options: { url: { type: "string" }, voice: { type: "string" }, "dry-run": { type: "boolean", default: false } },
});
const env = (name: string) => process.env[name]?.trim() || undefined;

const BASE_URL = (env("ELEVENLABS_BASE_URL") ?? "https://api.elevenlabs.io").replace(/\/$/, "");
const SECRET_NAME = "lernbuddy_tool_secret";
const WEBHOOK_NAME = "Lernbuddy post-call";

function stop(message: string): never {
  console.error(`\n${message}\n`);
  process.exit(1);
}

const apiKey = env("ELEVENLABS_API_KEY") ?? stop("ELEVENLABS_API_KEY is missing in .env.local. Create one at https://elevenlabs.io/app/settings/api-keys");
const toolSecret = env("VOICE_TOOL_SECRET") ?? stop("VOICE_TOOL_SECRET is missing in .env.local. Create one with: openssl rand -hex 32");
const appUrl = (args.url ?? env("NEXT_PUBLIC_APP_URL") ?? "http://localhost:3000").replace(/\/$/, "");
const reachable = appUrl.startsWith("https://") && !/^https:\/\/(localhost|127\.|\[::1\])/.test(appUrl);

async function api<T>(method: string, path: string, body?: unknown): Promise<T> {
  if (args["dry-run"] && method !== "GET") {
    console.log(`\n${method} ${path}\n${JSON.stringify(body, null, 2)}`);
    return {} as T;
  }
  const response = await fetch(`${BASE_URL}${path}`, {
    method,
    headers: { "xi-api-key": apiKey, ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`${method} ${path} answered ${response.status}: ${text.slice(0, 600)}`);
  return (text ? JSON.parse(text) : {}) as T;
}

/** The shared secret lives in ElevenLabs' secret store, not in the tool definitions. */
async function saveSecret(): Promise<string> {
  const { secrets } = await api<{ secrets: { secret_id: string; name: string }[] }>("GET", "/v1/convai/secrets?page_size=100");
  const existing = secrets.find((secret) => secret.name === SECRET_NAME);
  const body = { name: SECRET_NAME, value: toolSecret };
  if (existing) {
    await api("PATCH", `/v1/convai/secrets/${existing.secret_id}`, { type: "update", ...body });
    return existing.secret_id;
  }
  const created = await api<{ secret_id?: string }>("POST", "/v1/convai/secrets", { type: "new", ...body });
  return created.secret_id ?? "<new secret>";
}

async function saveTools(secretId: string): Promise<string[]> {
  type Listed = { id: string; tool_config: { name: string; api_schema?: { request_headers?: Record<string, unknown> } } };
  const ids: string[] = [];
  for (const tool of AGENT_TOOLS) {
    const { tools } = await api<{ tools: Listed[] }>("GET", `/v1/convai/tools?${new URLSearchParams({ search: tool.name, page_size: "100" })}`);
    // Only touch tools we made ourselves: they carry our header.
    const existing = tools.find(
      ({ tool_config: config }) => config.name === tool.name && "x-lernbuddy-secret" in (config.api_schema?.request_headers ?? {}),
    );
    const body = toolRequest(tool, appUrl, secretId);
    if (existing) {
      await api("PATCH", `/v1/convai/tools/${existing.id}`, body);
      ids.push(existing.id);
    } else {
      const created = await api<{ id?: string }>("POST", "/v1/convai/tools", body);
      ids.push(created.id ?? `<new tool ${tool.name}>`);
    }
    console.log(`  tool ${tool.name} ${existing ? "updated" : "created"}`);
  }
  return ids;
}

async function saveWebhook(): Promise<{ id: string; secret?: string }> {
  const url = `${appUrl}/api/voice/webhook/elevenlabs`;
  const { webhooks } = await api<{ webhooks: { webhook_id: string; webhook_url: string; is_disabled: boolean }[] }>("GET", "/v1/workspace/webhooks");
  const existing = webhooks.find((webhook) => webhook.webhook_url === url && !webhook.is_disabled);
  if (existing) return { id: existing.webhook_id };
  const created = await api<{ webhook_id?: string; webhook_secret?: string }>("POST", "/v1/workspace/webhooks", {
    settings: { auth_type: "hmac", name: WEBHOOK_NAME, webhook_url: url },
  });
  return { id: created.webhook_id ?? "<new webhook>", secret: created.webhook_secret };
}

interface LibraryVoice {
  public_owner_id: string;
  voice_id: string;
  name: string;
  gender: string;
  descriptive?: string;
  preview_url?: string;
}

/** Without a chosen voice: the most used German conversational voice from the library. */
async function pickVoice(): Promise<string> {
  const chosen = args.voice ?? env("ELEVENLABS_VOICE_ID");
  if (chosen) return chosen;
  const query = new URLSearchParams({
    language: "de",
    category: "professional",
    use_cases: "conversational",
    sort: "usage_character_count_1y",
    page_size: "5",
  });
  const { voices } = await api<{ voices: LibraryVoice[] }>("GET", `/v1/shared-voices?${query}`);
  const [first] = voices;
  if (!first) stop("No German voice found. Pick one at https://elevenlabs.io/app/voice-library, add it to your voices and set ELEVENLABS_VOICE_ID.");
  console.log("\nGerman voices from the library, listen to them before you decide:");
  for (const voice of voices) {
    console.log(`  ${voice.voice_id}  ${voice.name} (${[voice.gender, voice.descriptive].filter(Boolean).join(", ")})  ${voice.preview_url ?? ""}`);
  }
  console.log(`Using ${first.name}. For another one, set ELEVENLABS_VOICE_ID and run this again.\n`);
  try {
    const added = await api<{ voice_id?: string }>("POST", `/v1/voices/add/${first.public_owner_id}/${first.voice_id}`, { new_name: first.name });
    return added.voice_id ?? first.voice_id;
  } catch (error) {
    stop(
      `Couldn't add ${first.name} to your voices (${error instanceof Error ? error.message : error}).\nAdd a voice yourself at https://elevenlabs.io/app/voice-library and set ELEVENLABS_VOICE_ID. Library voices need a paid plan.`,
    );
  }
}

console.log(`Setting up the voice agent at ${BASE_URL} for ${appUrl}`);
let toolIds: string[] = [];
let webhook: { id: string; secret?: string } | null = null;
if (reachable) {
  toolIds = await saveTools(await saveSecret());
  webhook = await saveWebhook();
} else {
  console.warn(`
  ElevenLabs can't reach ${appUrl}. Calls will work, but the tutor can't search
  material, read notes, save plans or switch modes by voice. To test that too,
  open a tunnel, for example: cloudflared tunnel --url http://localhost:3000
  and run: npm run voice:setup -- --url https://<your tunnel>
`);
}

const settings = agentRequest({
  toolIds,
  voiceId: await pickVoice(),
  llm: env("ELEVENLABS_LLM") ?? (env("AI_PROVIDER") === "anthropic" ? "claude-haiku-5-5" : "gemini-3.8-flash"),
  ttsModel: env("ELEVENLABS_TTS_MODEL") ?? "eleven_v4_turbo",
  webhookId: webhook?.id ?? null,
  monitoring: env("ELEVENLABS_MONITORING") === "true",
});
const knownAgent = env("ELEVENLABS_AGENT_ID");
let agentId = knownAgent;
if (knownAgent) {
  await api("PATCH", `/v1/convai/agents/${knownAgent}`, settings);
  console.log("  agent updated");
} else {
  agentId = (await api<{ agent_id?: string }>("POST", "/v1/convai/agents/create", settings)).agent_id;
  console.log("  agent created");
}

const lines = [
  knownAgent ? null : `ELEVENLABS_AGENT_ID=${agentId ?? "<new agent>"}`,
  webhook?.secret ? `ELEVENLABS_WEBHOOK_SECRET=${webhook.secret}` : null,
].filter(Boolean);
if (lines.length > 0) {
  console.log(`\nAdd this to .env.local and to your hosting settings${webhook?.secret ? " (the webhook secret is shown only once)" : ""}:\n\n${lines.join("\n")}\n`);
} else {
  console.log("\nDone. Nothing to change in your environment.");
}
if (webhook && !webhook.secret && !env("ELEVENLABS_WEBHOOK_SECRET")) {
  console.warn("The post-call webhook exists already, but ELEVENLABS_WEBHOOK_SECRET isn't set.\nDelete the webhook at https://elevenlabs.io/app/settings/webhooks and run this again to get a new secret.");
}
