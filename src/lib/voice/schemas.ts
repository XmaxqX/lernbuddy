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

/** The signed-in student and the call from the address. */
export async function requireCall(params: Promise<{ id: string }>): Promise<{ userId: string; sessionId: string }> {
  const [user, { id }] = await Promise.all([requireApiUser(), params]);
  if (!z.uuid().safeParse(id).success) throw new ApiError("notFound", 404);
  return { userId: user.id, sessionId: id };
}
