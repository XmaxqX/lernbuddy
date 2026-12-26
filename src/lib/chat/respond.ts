import "server-only";

import { isStepCount, type ModelMessage, streamText, tool, type ToolSet } from "ai";
import { z } from "zod";

import { tutorAi } from "../ai/provider";
import { recordAnswer } from "../ai/usage";
import { estimateTokens } from "../documents/chunk";
import { log } from "../log";
import type { Json } from "../supabase/database.types";
import type { createClient } from "../supabase/server";
import { type Excerpt, formatExcerpts, usedCitations } from "../tutor/citations";
import { loadMaterialContext, loadStudentContext } from "../tutor/context";
import { GRADED_MODES, type LearningMode } from "../tutor/modes";
import { planningUpdateSchema, savePlanningUpdate } from "../tutor/planning";
import { buildChatPrompt } from "../tutor/prompt";
import { searchMaterials } from "../tutor/retrieval";
import { fitMessages } from "./fit";
import { getScore, type Thread, toChatMessage } from "./store";
import type { ChatAttachment, ChatEvent, ChatMessage } from "./types";

const HISTORY = 30;
const MESSAGES_WITH_PHOTOS = 3;

interface RespondInput {
  userId: string;
  supabase: Awaited<ReturnType<typeof createClient>>;
  thread: Thread;
  mode: LearningMode;
  answerId: string;
  /** Exam drill: how long the student took. */
  answerSeconds: number | null;
  emit: (event: ChatEvent) => void;
}

/**
 * Writes the tutor's next message: loads context, streams the answer, saves it.
 * Runs to the end even if the student closes the tab, so the answer is there
 * when they come back.
 */
export async function respondToThread({ userId, supabase, thread, mode, answerId, answerSeconds, emit }: RespondInput) {
  const { data: rows, error } = await supabase
    .from("chat_messages")
    .select("id, role, content, mode, attachments, citations, created_at")
    .eq("thread_id", thread.id)
    .order("created_at", { ascending: false })
    .limit(HISTORY);
  if (error) throw new Error(error.message);
  const history = rows.reverse().map(toChatMessage);
  const question = history.at(-1);
  if (!question || question.role !== "student") throw new Error("nothing to answer");

  const ai = tutorAi();
  const limit = ai.chat.maxPromptTokens;
  const [student, material, excerpts, messages] = await Promise.all([
    loadStudentContext(userId),
    loadMaterialContext(userId, thread.documentIds),
    findExcerpts(userId, thread, history, limit ? 3 : 6),
    toModelMessages(history, supabase, answerSeconds, limit ? 1 : MESSAGES_WITH_PHOTOS),
  ]);

  const instructions = buildChatPrompt({ mode, student, material, excerpts: formatExcerpts(excerpts) });
  const result = streamText({
    model: ai.chat.model,
    instructions,
    messages: limit ? fitMessages(messages, limit - estimateTokens(instructions)) : messages,
    tools: tutorTools({ userId, supabase, threadId: thread.id, mode, emit }),
    stopWhen: isStepCount(4),
    reasoning: "low",
    maxOutputTokens: 8000, // includes the model's own thinking
    maxRetries: 2,
    timeout: { totalMs: 150_000, firstChunkMs: 45_000 },
    // Errors arrive as stream parts below; this keeps the SDK from printing them as well.
    onError: () => {},
  });

  let text = "";
  let failure: unknown;
  for await (const part of result.stream) {
    if (part.type === "text-delta") {
      text += part.text;
      emit({ type: "text", delta: part.text });
    } else if (part.type === "text-start" && text && !/\s$/.test(text)) {
      // Text before and after a tool call are separate blocks.
      text += "\n\n";
      emit({ type: "text", delta: "\n\n" });
    } else if (part.type === "error") {
      failure = part.error;
    }
  }
  text = text.trim();
  if (!text) throw failure ?? new Error("empty answer");
  if (failure) log.warn("chat.answer_cut_short", { userId, threadId: thread.id, error: failure });

  const citations = usedCitations(text, excerpts);
  const { data: saved, error: saveError } = await supabase
    .from("chat_messages")
    .insert({
      id: answerId,
      user_id: userId,
      thread_id: thread.id,
      role: "tutor",
      content: text,
      mode,
      citations: citations as unknown as NonNullable<Json>,
    })
    .select("id, role, content, mode, attachments, citations, created_at")
    .single();
  if (saveError) throw new Error(saveError.message);
  await supabase.from("chat_threads").update({ last_message_at: saved.created_at }).eq("id", thread.id);

  emit({ type: "done", message: toChatMessage(saved) });

  await recordAnswer({ userId, kind: "chat", refId: thread.id }, { provider: ai.provider, id: ai.chat.id }, await result.steps);
}

/** Short replies like "warum?" only make sense together with the message before. */
async function findExcerpts(userId: string, thread: Thread, history: ChatMessage[], most: number): Promise<Excerpt[]> {
  const question = history.at(-1)?.content ?? "";
  const before = question.length < 80 ? (history.at(-2)?.content.slice(-300) ?? thread.topic ?? "") : "";
  const selected = thread.documentIds.length > 0 || thread.subjectId !== null;
  try {
    return await searchMaterials({
      userId,
      query: `${before} ${question}`,
      documentIds: thread.documentIds,
      subjectId: thread.subjectId,
      limit: Math.min(most, selected ? 6 : 4),
      refId: thread.id,
    });
  } catch (error) {
    // Better an answer without sources than no answer.
    log.error("chat.retrieval_failed", { userId, threadId: thread.id, error });
    return [];
  }
}

async function toModelMessages(
  history: ChatMessage[],
  supabase: RespondInput["supabase"],
  answerSeconds: number | null,
  photoMessages: number,
): Promise<ModelMessage[]> {
  const withPhotos = new Set(
    history
      .filter((message) => message.attachments.length > 0)
      .slice(-photoMessages)
      .map((message) => message.id),
  );
  // A conversation has to start with the student.
  const start = history.findIndex((message) => message.role === "student");
  return Promise.all(
    history.slice(start).map(async (message, index, all): Promise<ModelMessage> => {
      if (message.role === "tutor") return { role: "assistant", content: message.content };
      const isLast = index === all.length - 1;
      const timing = isLast && answerSeconds !== null ? `\n(Answer time: ${answerSeconds} seconds)` : "";
      const text = `${message.content || "(photo)"}${timing}`;
      if (message.attachments.length === 0) return { role: "user", content: text };
      if (!withPhotos.has(message.id)) return { role: "user", content: `${text}\n(earlier photo, no longer attached)` };
      const photos = await Promise.all(message.attachments.map((attachment) => loadPhoto(attachment, supabase)));
      return {
        role: "user",
        content: [
          ...photos.filter((photo) => photo !== null).map((data) => ({ type: "file" as const, data, mediaType: "image/jpeg" })),
          { type: "text", text },
        ],
      };
    }),
  );
}

async function loadPhoto(attachment: ChatAttachment, supabase: RespondInput["supabase"]): Promise<Uint8Array | null> {
  const { data, error } = await supabase.storage.from("uploads").download(attachment.path);
  if (error) return null;
  return new Uint8Array(await data.arrayBuffer());
}

interface ToolContext {
  userId: string;
  supabase: RespondInput["supabase"];
  threadId: string;
  mode: LearningMode;
  emit: RespondInput["emit"];
}

function tutorTools({ userId, supabase, threadId, mode, emit }: ToolContext): ToolSet {
  const update_study_plan = tool({
    description: "Saves what the student says about their next topic, an exam or test, or when they want to study next.",
    inputSchema: planningUpdateSchema,
    execute: async (input) => (await savePlanningUpdate(userId, input, "student")).message,
  });
  if (!GRADED_MODES.includes(mode)) return { update_study_plan };

  const record_answer = tool({
    description: "Records whether the student's answer to your last question was right. Call it once per graded answer.",
    inputSchema: z.object({
      topic: z.string().describe("Topic in at most five words, in the student's language. Reuse earlier names."),
      question: z.string().describe("The question you had asked, shortened"),
      correct: z.boolean(),
    }),
    execute: async ({ topic, question, correct }) => {
      const { error } = await supabase.from("quiz_answers").insert({
        user_id: userId,
        thread_id: threadId,
        topic: topic.trim().slice(0, 120) || "?",
        question: question.slice(0, 1000),
        correct,
      });
      if (error) throw new Error(error.message);
      const score = await getScore(threadId);
      emit({ type: "score", score });
      return `Recorded. ${score.correct} of ${score.total} correct so far.`;
    },
  });
  return { update_study_plan, record_answer };
}
