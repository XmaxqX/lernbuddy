import { json, requireApiUser, respond } from "@/lib/api";
import { serverEnv } from "@/lib/env";
import { log } from "@/lib/log";
import { limitRate } from "@/lib/rate-limit";
import { sameSecret } from "@/lib/secrets";
import { TOOL_SECRET_HEADER, TOOL_SESSION_HEADER } from "@/lib/voice/agent";
import { readSessionToken } from "@/lib/voice/session-token";
import { isVoiceTool, runVoiceTool } from "@/lib/voice/tools";

export const maxDuration = 30;

/**
 * What the tutor looks up or saves during a call. Two ways lead here:
 * - ElevenLabs calls it from its servers, with the shared secret in a header.
 * - With Gemini Live the student's browser passes the request on. It never sees
 *   the secret, so the student has to be signed in, and it has to be their call.
 * Either way, a token signed with the secret says which call it is.
 */
export async function POST(request: Request, { params }: RouteContext<"/api/voice/tools/[tool]">) {
  return respond(async () => {
    const { tool } = await params;
    const secret = request.headers.get(TOOL_SECRET_HEADER);
    if (secret !== null && !sameSecret(secret, serverEnv().VOICE_TOOL_SECRET)) {
      log.warn("voice.tool_rejected", { tool, reason: "secret" });
      return json({ error: "unauthorized" }, { status: 401 });
    }
    const student = secret === null ? await requireApiUser() : null;
    if (student) await limitRate("tool", student.id, request);
    const sessionId = readSessionToken(request.headers.get(TOOL_SESSION_HEADER));
    if (!sessionId) {
      log.warn("voice.tool_rejected", { tool, reason: "session" });
      return json({ error: "unauthorized" }, { status: 401 });
    }
    if (!isVoiceTool(tool)) return json({ error: "notFound" }, { status: 404 });
    return json(await runVoiceTool(tool, sessionId, await request.json().catch(() => ({})), student?.id));
  });
}
