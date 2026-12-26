import "server-only";

import { z } from "zod";

import { ApiError, requireApiUser } from "../api";
import { TURNS_PER_CONNECTION } from "./types";

/** What the call screen may send along with every request. */
export const turnsSchema = z
  .array(
    z.object({
      seq: z.number().int().min(0).max(TURNS_PER_CONNECTION * 100),
      role: z.enum(["student", "tutor"]),
      text: z.string().max(20_000),
    }),
  )
  .max(500)
  .default([]);

const count = z.number().min(0).max(1e9);

/** What the browser reports when it talks to the voice provider directly. */
export const reportSchema = {
  resumeHandle: z.string().min(1).max(4000).optional(),
  usage: z
    .object({
      audioInSeconds: count,
      audioOutSeconds: count,
      tokens: z.object({ textIn: count, textInCached: count, audioIn: count, audioInCached: count, textOut: count, audioOut: count }),
    })
    .optional(),
};

/** The signed-in student and the call from the address. */
export async function requireCall(params: Promise<{ id: string }>): Promise<{ userId: string; sessionId: string }> {
  const [user, { id }] = await Promise.all([requireApiUser(), params]);
  if (!z.uuid().safeParse(id).success) throw new ApiError("notFound", 404);
  return { userId: user.id, sessionId: id };
}
