import { z } from "zod";

import { ApiError, json, requireApiUser, respond } from "@/lib/api";
import { closeChat } from "@/lib/notes/sessions";

/** Sent when the student leaves a chat or presses "Done". Answers with the summary, if there is one. */
export async function POST(_request: Request, { params }: RouteContext<"/api/chat/[threadId]/close">) {
  return respond(async () => {
    const user = await requireApiUser();
    const id = z.uuid().safeParse((await params).threadId);
    if (!id.success) throw new ApiError("notFound", 404);
    return json({ summaryId: await closeChat(user.id, id.data) });
  });
}
