import { z } from "zod";

import { ApiError, json, requireApiUser, respond } from "@/lib/api";
import { getMessages, getScore, getThread } from "@/lib/chat/store";

/** Lets the chat catch up after the connection was gone. */
export async function GET(_request: Request, { params }: RouteContext<"/api/chat/[threadId]">) {
  return respond(async () => {
    await requireApiUser();
    const id = z.uuid().parse((await params).threadId);
    if (!(await getThread(id))) throw new ApiError("notFound", 404);
    const [messages, score] = await Promise.all([getMessages(id), getScore(id)]);
    return json({ messages, score });
  });
}
