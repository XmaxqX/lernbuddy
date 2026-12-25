import { json, respond } from "@/lib/api";
import { serverEnv } from "@/lib/env";
import { log } from "@/lib/log";
import { sameSecret } from "@/lib/secrets";
import { TOOL_SECRET_HEADER, TOOL_SESSION_HEADER } from "@/lib/voice/agent";
import { readSessionToken } from "@/lib/voice/session-token";
import { isVoiceTool, runVoiceTool } from "@/lib/voice/tools";

export const maxDuration = 30;

/**
 * Called by the voice provider while a call is running. The shared secret says
 * that it is the provider, the signed token says which student's call it is.
 */
export async function POST(request: Request, { params }: RouteContext<"/api/voice/tools/[tool]">) {
  return respond(async () => {
    const { tool } = await params;
    if (!sameSecret(request.headers.get(TOOL_SECRET_HEADER), serverEnv().VOICE_TOOL_SECRET)) {
      log.warn("voice.tool_rejected", { tool, reason: "secret" });
      return json({ error: "unauthorized" }, { status: 401 });
    }
    const sessionId = readSessionToken(request.headers.get(TOOL_SESSION_HEADER));
    if (!sessionId) {
      log.warn("voice.tool_rejected", { tool, reason: "session" });
      return json({ error: "unauthorized" }, { status: 401 });
    }
    if (!isVoiceTool(tool)) return json({ error: "notFound" }, { status: 404 });
    return json(await runVoiceTool(tool, sessionId, await request.json().catch(() => ({}))));
  });
}
