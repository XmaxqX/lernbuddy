import { z } from "zod";

import { json, readJson, respond } from "@/lib/api";
import { limitRate } from "@/lib/rate-limit";
import { requireCall, turnsSchema } from "@/lib/voice/schemas";
import { reconnectCall } from "@/lib/voice/session";

const input = z.object({ turns: turnsSchema });

/** A new connection for the same call, within ten minutes and without another credit. */
export async function POST(request: Request, { params }: RouteContext<"/api/voice/[id]/reconnect">) {
  return respond(async () => {
    const { userId, sessionId } = await requireCall(params);
    const { turns } = await readJson(request, input);
    await limitRate("reconnect", userId, request);
    return json(await reconnectCall(userId, sessionId, turns));
  });
}
