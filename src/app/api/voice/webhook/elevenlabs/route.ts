import { json, respond } from "@/lib/api";
import { serverEnv } from "@/lib/env";
import { log } from "@/lib/log";
import { isSignedByElevenLabs, readPostCallWebhook } from "@/lib/voice/elevenlabs";
import { recordProviderCall } from "@/lib/voice/session";

export const maxDuration = 60;

/** Post-call webhook: the full transcript, the real length and what it cost. */
export async function POST(request: Request) {
  return respond(async () => {
    const secret = serverEnv().ELEVENLABS_WEBHOOK_SECRET;
    const body = await request.text();
    if (!secret || !isSignedByElevenLabs(body, request.headers.get("elevenlabs-signature"), secret)) {
      log.warn("voice.webhook_rejected", { configured: Boolean(secret) });
      return json({ error: "unauthorized" }, { status: 401 });
    }
    const report = readPostCallWebhook(body);
    // Unknown conversations, like tests from the dashboard, are fine. An error would only make ElevenLabs retry.
    const known = report ? await recordProviderCall(report.conversationId, report.call) : false;
    return json({ received: true, known });
  });
}
