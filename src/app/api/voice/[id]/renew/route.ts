import { z } from "zod";

import { json, readJson, respond } from "@/lib/api";
import { requireCall } from "@/lib/voice/schemas";
import { renewConnection } from "@/lib/voice/session";

export const maxDuration = 30;

const input = z.object({ conversationId: z.string().min(1).max(200) });

/** The next token for a running call. See lib/voice/gemini-live.ts for why the first one is short. */
export async function POST(request: Request, { params }: RouteContext<"/api/voice/[id]/renew">) {
  return respond(async () => {
    const { userId, sessionId } = await requireCall(params);
    return json(await renewConnection(userId, sessionId, (await readJson(request, input)).conversationId));
  });
}
