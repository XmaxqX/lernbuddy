import { z } from "zod";

import { json, readJson, respond } from "@/lib/api";
import { LEARNING_MODES } from "@/lib/tutor/modes";
import { requireCall } from "@/lib/voice/schemas";
import { setCallMode } from "@/lib/voice/session";

const input = z.object({ mode: z.enum(LEARNING_MODES) });

export async function POST(request: Request, { params }: RouteContext<"/api/voice/[id]/mode">) {
  return respond(async () => {
    const { userId, sessionId } = await requireCall(params);
    await setCallMode(userId, sessionId, (await readJson(request, input)).mode);
    return json({ ok: true });
  });
}
