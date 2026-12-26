import { z } from "zod";

import { json, readJson, respond } from "@/lib/api";
import { reportSchema, requireCall, turnsSchema } from "@/lib/voice/schemas";
import { endCall } from "@/lib/voice/session";
import { END_REASONS } from "@/lib/voice/types";

export const maxDuration = 60;

const input = z.object({
  reason: z.enum(END_REASONS),
  turns: turnsSchema,
  conversationId: z.string().min(1).max(200).optional(),
  ...reportSchema,
});

/** Hangs up for good and settles the credit. */
export async function POST(request: Request, { params }: RouteContext<"/api/voice/[id]/end">) {
  return respond(async () => {
    const { userId, sessionId } = await requireCall(params);
    const { reason, turns, conversationId, ...report } = await readJson(request, input);
    return json({ state: await endCall(userId, sessionId, reason, turns, conversationId ? { ...report, conversationId } : undefined) });
  });
}
