import { z } from "zod";

import { json, readJson, respond } from "@/lib/api";
import { reportSchema, requireCall, turnsSchema } from "@/lib/voice/schemas";
import { beatCall } from "@/lib/voice/session";

export const maxDuration = 60;

const input = z.object({
  event: z.enum(["open", "beat", "close"]),
  conversationId: z.string().min(1).max(200),
  turns: turnsSchema,
  ...reportSchema,
});

/** Every 15 seconds from the call screen. The answer carries the time that is really left. */
export async function POST(request: Request, { params }: RouteContext<"/api/voice/[id]/beat">) {
  return respond(async () => {
    const { userId, sessionId } = await requireCall(params);
    return json({ state: await beatCall(userId, sessionId, await readJson(request, input)) });
  });
}
