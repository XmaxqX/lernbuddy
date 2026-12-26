import { after } from "next/server";
import { z } from "zod";

import { AiBusyError } from "@/lib/ai/free-router";
import { ApiError, readJson, requireConsent, respond } from "@/lib/api";
import { respondToThread } from "@/lib/chat/respond";
import { getThread } from "@/lib/chat/store";
import type { ChatEvent } from "@/lib/chat/types";
import { serverEnv } from "@/lib/env";
import { log } from "@/lib/log";
import { clientAddress, limitRate } from "@/lib/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { isHuman, turnstileEnabled } from "@/lib/turnstile";
import { LEARNING_MODES } from "@/lib/tutor/modes";

export const maxDuration = 180;

const input = z.object({
  threadId: z.uuid(),
  questionId: z.uuid(),
  answerId: z.uuid(),
  text: z.string().trim().max(12_000),
  attachments: z.array(z.object({ path: z.string().max(300), name: z.string().max(200) })).max(4).default([]),
  mode: z.enum(LEARNING_MODES),
  answerSeconds: z.number().int().min(0).max(36_000).nullable().default(null),
  /** Only asked for before the first message of a new account. */
  humanToken: z.string().max(4000).nullable().default(null),
});

/** Saves the student's message and streams the tutor's answer, one JSON event per line. */
export async function POST(request: Request) {
  return respond(async () => {
    const user = await requireConsent();
    const body = await readJson(request, input);
    if (!body.text && body.attachments.length === 0) throw new ApiError("invalid", 400);
    if (body.attachments.some(({ path }) => !path.startsWith(`${user.id}/chat/`) || path.includes(".."))) {
      throw new ApiError("invalid", 400);
    }
    await limitRate("chat", user.id, request);
    if (turnstileEnabled() && !user.checkedHuman) {
      if (!body.humanToken || !(await isHuman(body.humanToken, clientAddress(request.headers)))) throw new ApiError("human", 403);
      const { error } = await createAdminClient().from("profiles").update({ human_checked_at: new Date().toISOString() }).eq("id", user.id);
      if (error) throw new Error(error.message);
    }

    const [supabase, thread] = await Promise.all([createClient(), getThread(body.threadId)]);
    if (!thread) throw new ApiError("notFound", 404);

    const limit = serverEnv().CHAT_DAILY_LIMIT;
    if (limit > 0) {
      const { count, error } = await supabase
        .from("chat_messages")
        .select("id", { count: "exact", head: true })
        .eq("role", "student")
        .gte("created_at", new Date(Date.now() - 86_400_000).toISOString());
      if (error) throw new Error(error.message);
      if ((count ?? 0) >= limit) throw new ApiError("limit", 429);
    }

    const { error: insertError } = await supabase.from("chat_messages").insert({
      id: body.questionId,
      user_id: user.id,
      thread_id: thread.id,
      role: "student",
      content: body.text,
      mode: body.mode,
      attachments: body.attachments,
    });
    // The same question again is a retry after a lost connection: just answer it.
    if (insertError && insertError.code !== "23505") throw new Error(insertError.message);

    const { error: threadError } = await supabase
      .from("chat_threads")
      .update({
        mode: body.mode,
        last_message_at: new Date().toISOString(),
        ...(thread.title ? {} : { title: titleFrom(body.text, body.attachments[0]?.name) }),
      })
      .eq("id", thread.id);
    if (threadError) throw new Error(threadError.message);

    const encoder = new TextEncoder();
    let work: Promise<void> = Promise.resolve();
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        let open = true;
        const emit = (event: ChatEvent) => {
          if (!open) return;
          try {
            controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
          } catch {
            open = false; // The student left. Keep writing, they'll find the answer later.
          }
        };
        work = respondToThread({
          userId: user.id,
          supabase,
          thread,
          mode: body.mode,
          answerId: body.answerId,
          answerSeconds: body.answerSeconds,
          emit,
        })
          .catch((error: unknown) => {
            log.error("chat.answer_failed", { userId: user.id, threadId: thread.id, error });
            emit({ type: "error", code: error instanceof AiBusyError ? "busy" : "failed" });
          })
          .finally(() => {
            if (!open) return;
            open = false;
            try {
              controller.close();
            } catch {
              // Already closed by the browser.
            }
          });
      },
    });
    after(() => work);

    return new Response(stream, {
      headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store", "X-Accel-Buffering": "no" },
    });
  });
}

function titleFrom(text: string, photo: string | undefined): string {
  const line = text.replace(/\s+/g, " ").trim();
  if (!line) return photo ?? "Foto";
  if (line.length <= 70) return line;
  const cut = line.slice(0, 70);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), 40))} …`;
}
