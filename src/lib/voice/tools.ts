import "server-only";

import { z } from "zod";

import { ApiError } from "../api";
import { log } from "../log";
import { createAdminClient } from "../supabase/admin";
import { pageLabel } from "../tutor/citations";
import { LEARNING_MODES, MODE_PROMPTS } from "../tutor/modes";
import { lookUpNotes } from "../tutor/notes-lookup";
import { planningUpdateSchema, savePlanningUpdate } from "../tutor/planning";
import { searchMaterials } from "../tutor/retrieval";
import type { AgentToolName } from "./agent";
import { setCallMode, type VoiceSessionRow } from "./session";
import { isOpen } from "./types";

const RESULTS = 4;
const EXCERPT_CHARACTERS = 1400;

type Tool = (session: VoiceSessionRow, input: unknown) => Promise<Record<string, unknown>>;

/** What the voice agent can do during a call. Answers are written for the language model. */
const tools: Record<AgentToolName, Tool> = {
  async search_materials(session, input) {
    const { query, document_ids } = z.object({ query: z.string().trim().min(1).max(500), document_ids: z.array(z.string()).nullish() }).parse(input);
    // Ids come from a model. Unusable ones fall back to what was selected for the call.
    const asked = (document_ids ?? []).filter((id) => z.uuid().safeParse(id).success);
    const excerpts = await searchMaterials({
      userId: session.user_id,
      query,
      documentIds: asked.length > 0 ? asked : session.document_ids,
      subjectId: session.subject_id,
      limit: RESULTS,
      refId: session.id,
    });
    if (excerpts.length === 0) return { results: [], note: "Nothing in the student's material matches this. Tell them so." };
    return {
      results: excerpts.map((excerpt) => ({
        document: excerpt.documentName,
        page: pageLabel(excerpt)?.replace(/^p\. /, "") ?? null,
        heading: excerpt.heading,
        text: excerpt.content.slice(0, EXCERPT_CHARACTERS),
      })),
    };
  },

  async read_notes(session, input) {
    const { topic } = z.object({ topic: z.string().max(200).nullish() }).parse(input);
    return { notes: await lookUpNotes(session.user_id, topic) };
  },

  async save_plan(session, input) {
    const result = await savePlanningUpdate(session.user_id, planningUpdateSchema.parse(input), "student");
    return { result: result.message };
  },

  async switch_mode(session, input) {
    const { mode } = z.object({ mode: z.enum(LEARNING_MODES) }).parse(input);
    await setCallMode(session.user_id, session.id, mode);
    const { name, instructions } = MODE_PROMPTS[mode];
    return { mode: name, instructions: `Follow these instead of the earlier mode instructions:\n${instructions}` };
  },
};

export function isVoiceTool(name: string): name is AgentToolName {
  return Object.hasOwn(tools, name);
}

/** `userId`, if given, has to be the student whose call it is. */
export async function runVoiceTool(name: AgentToolName, sessionId: string, input: unknown, userId?: string): Promise<Record<string, unknown>> {
  const { data: session, error } = await createAdminClient().from("voice_sessions").select("*").eq("id", sessionId).maybeSingle();
  if (error) throw new Error(error.message);
  if (userId && session && session.user_id !== userId) throw new ApiError("notFound", 404);
  if (!session || !isOpen(session.status)) {
    return { error: "The time of this call is over. Say goodbye in one sentence and call end_call." };
  }
  const started = Date.now();
  try {
    const answer = await tools[name](session, input);
    log.info("voice.tool", { sessionId, tool: name, ms: Date.now() - started });
    return answer;
  } catch (cause) {
    log.warn("voice.tool_failed", { sessionId, tool: name, error: cause });
    // An answer the model can work with keeps the conversation going.
    return { error: cause instanceof z.ZodError ? "Something was missing or invalid. Ask the student and try again." : "This didn't work. Carry on without it." };
  }
}
