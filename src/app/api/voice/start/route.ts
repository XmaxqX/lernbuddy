import { z } from "zod";

import { ApiError, json, readJson, requireApiUser, respond } from "@/lib/api";
import { MissingEnvError } from "@/lib/env";
import { log } from "@/lib/log";
import { LEARNING_MODES } from "@/lib/tutor/modes";
import { startCall } from "@/lib/voice/session";

const input = z.object({
  requestId: z.uuid(),
  mode: z.enum(LEARNING_MODES),
  language: z.enum(["de", "en"]),
  subjectId: z.uuid().nullable().default(null),
  topic: z.string().trim().max(200).nullable().default(null),
  documentIds: z.array(z.uuid()).max(20).default([]),
});

/** Reserves one credit and returns everything the browser needs to connect. */
export async function POST(request: Request) {
  return respond(async () => {
    const user = await requireApiUser();
    const body = await readJson(request, input);
    try {
      return json(await startCall(user.id, body));
    } catch (error) {
      if (!(error instanceof MissingEnvError)) throw error;
      log.error("voice.not_configured", { error });
      throw new ApiError("voiceUnavailable", 503);
    }
  });
}
