import "server-only";

import { generateText, Output } from "ai";

import { tutorAi } from "../ai/provider";
import { recordUsage } from "../ai/usage";
import type { Job, JobHandler } from "../jobs/queue";
import { log } from "../log";
import { createAdminClient } from "../supabase/admin";
import type { Database, Json } from "../supabase/database.types";
import { findOrCreateSubject, matchSubject } from "../tutor/planning";
import { type Analysis, ANALYSIS_INSTRUCTIONS, analysisSchema, buildAnalysisPrompt, type OpenNote } from "./analysis";
import { type ExistingNote, type ExistingTopic, type Finding, mergeProgress, planNotes, type TopicProgress } from "./plan-notes";
import { refreshKnowledgeSummary } from "./refresh";

type SummaryRow = Database["public"]["Tables"]["session_summaries"]["Row"];

interface Conversation {
  turns: { role: "student" | "tutor"; text: string }[];
  graded: { topic: string; question: string; correct: boolean }[];
  subjectId: string | null;
  language: "de" | "en";
  /** Chat: time of the last message that is covered. */
  until: string | null;
}

/** Less than this from the student and there is nothing to learn from it. */
const MIN_STUDENT_CHARACTERS = 30;

/** Turns the transcript of a session into notes, mastery, flashcards and a summary. */
export const notesHandler: JobHandler = {
  async run(job: Job) {
    const admin = createAdminClient();
    const { data: summary, error } = await admin.from("session_summaries").select("*").eq("id", job.ref_id).maybeSingle();
    if (error) throw new Error(error.message);
    if (!summary || summary.status !== "pending") return;

    const conversation = await loadConversation(summary);
    const said = conversation?.turns.filter((turn) => turn.role === "student").reduce((sum, turn) => sum + turn.text.length, 0) ?? 0;
    if (!conversation || said < MIN_STUDENT_CHARACTERS) {
      await finishEmpty(summary, conversation?.until ?? null);
      return;
    }

    const existing = await loadExisting(summary.user_id);
    const openNotes: (OpenNote & { id: string })[] = existing.notes
      .filter((note) => !note.resolved && (note.type === "mistake" || note.type === "open_question"))
      .slice(0, 40)
      .map((note, index) => ({ ref: `N${index + 1}`, id: note.id, topic: note.topic, type: note.type as OpenNote["type"], content: note.content }));

    const ai = tutorAi();
    const { output: analysis, usage } = await generateText({
      model: ai.fast.model,
      instructions: ANALYSIS_INSTRUCTIONS,
      prompt: buildAnalysisPrompt({
        language: conversation.language,
        kind: summary.kind,
        subject: existing.subjects.find((subject) => subject.id === conversation.subjectId)?.name ?? null,
        subjects: existing.subjects.map((subject) => subject.name),
        topics: existing.topics.slice(0, 60).map((topic) => ({
          subject: existing.subjects.find((subject) => subject.id === topic.subjectId)?.name ?? null,
          topic: topic.topic,
          score: topic.score,
          summary: existing.notes.find((note) => note.type === "summary" && !note.edited && note.subjectId === topic.subjectId && note.topic === topic.topic)?.content.slice(0, 600) ?? null,
        })),
        openNotes,
        graded: conversation.graded,
        earlierSummary: summary.summary,
        turns: conversation.turns,
      }),
      output: Output.object({ name: "session_notes", schema: analysisSchema }),
      reasoning: "low",
      maxOutputTokens: 12_000,
      maxRetries: 2,
      timeout: { totalMs: 170_000 },
    });
    await recordUsage({
      userId: summary.user_id,
      kind: "notes",
      provider: ai.provider,
      model: ai.fast.id,
      refId: summary.id,
      inputTokens: usage.inputTokens,
      outputTokens: usage.outputTokens,
    });

    const refs = new Map(openNotes.map((note) => [note.ref, note.id]));
    const ids = (list: string[]) => list.flatMap((ref) => refs.get(ref.trim()) ?? []);
    const findings: Finding[] = [];
    for (const { subject, repeated_note_ids, resolved_note_ids, ...topic } of analysis.topics) {
      const graded = gradedFor(topic.topic, analysis, conversation.graded);
      findings.push({
        ...topic,
        ...(graded ?? {}),
        subjectId: await subjectIdFor(summary.user_id, subject, conversation.subjectId, existing.subjects),
        repeatedNoteIds: ids(repeated_note_ids),
        resolvedNoteIds: ids(resolved_note_ids),
      });
    }

    const { progress, ...changes } = planNotes(findings, existing);
    const allProgress = mergeProgress((summary.progress ?? []) as unknown as TopicProgress[], progress);
    const { error: commitError } = await admin.rpc("commit_session_notes", {
      p_user_id: summary.user_id,
      p_summary_id: summary.id,
      p_changes: {
        ...changes,
        noted_until: conversation.until,
        summary: {
          title: analysis.title.trim().slice(0, 120) || null,
          summary: analysis.summary.trim().slice(0, 2000),
          topics: allProgress.map((item) => item.topic),
          next_step: analysis.next_step.trim().slice(0, 500) || null,
          progress: allProgress,
        },
      } as unknown as Json,
    });
    if (commitError) throw new Error(commitError.message);
    log.info("notes.written", {
      userId: summary.user_id,
      summaryId: summary.id,
      kind: summary.kind,
      topics: findings.length,
      notes: changes.notes_insert.length,
      updates: changes.notes_update.length,
      cards: changes.flashcards.length,
    });
    await refreshKnowledgeSummary(summary.user_id);
  },

  async gaveUp(job) {
    await createAdminClient().from("session_summaries").update({ status: "failed" }).eq("id", job.ref_id).eq("status", "pending");
  },
};

async function finishEmpty(summary: SummaryRow, until: string | null) {
  const admin = createAdminClient();
  // An earlier part of the same chat may already have notes. Keep showing those.
  await admin.from("session_summaries").update({ status: summary.summary ? "ready" : "empty" }).eq("id", summary.id);
  if (summary.kind === "chat" && until) await admin.from("chat_threads").update({ noted_until: until }).eq("id", summary.source_id);
}

async function loadConversation(summary: SummaryRow): Promise<Conversation | null> {
  const admin = createAdminClient();
  const { data: profile } = await admin.from("profiles").select("tutor_language").eq("id", summary.user_id).single();
  const fallback = profile?.tutor_language === "en" ? "en" : "de";

  if (summary.kind === "voice") {
    const [{ data: session }, { data: turns, error }] = await Promise.all([
      admin.from("voice_sessions").select("subject_id, language").eq("id", summary.source_id).maybeSingle(),
      admin.from("transcripts").select("role, content").eq("voice_session_id", summary.source_id).order("seq").limit(3000),
    ]);
    if (error) throw new Error(error.message);
    if (!session) return null;
    const spoken = turns.map((turn) => ({ role: turn.role === "student" ? ("student" as const) : ("tutor" as const), text: turn.content }));
    return { turns: spoken, graded: [], subjectId: session.subject_id, language: languageOf(spoken, session.language === "en" ? "en" : "de"), until: null };
  }

  const { data: thread } = await admin.from("chat_threads").select("subject_id, noted_until").eq("id", summary.source_id).maybeSingle();
  if (!thread) return null;
  const since = thread.noted_until ?? "1970-01-01T00:00:00Z";
  const [messages, graded] = await Promise.all([
    admin
      .from("chat_messages")
      .select("role, content, attachments, created_at")
      .eq("thread_id", summary.source_id)
      .gt("created_at", since)
      .order("created_at", { ascending: false })
      .limit(300),
    admin.from("quiz_answers").select("topic, question, correct").eq("thread_id", summary.source_id).gt("created_at", since).order("created_at").limit(200),
  ]);
  if (messages.error) throw new Error(messages.error.message);
  if (graded.error) throw new Error(graded.error.message);
  const turns = messages.data.reverse().map((message) => ({
    role: message.role === "student" ? ("student" as const) : ("tutor" as const),
    text: `${message.content}${Array.isArray(message.attachments) && message.attachments.length > 0 ? " (with a photo)" : ""}`,
  }));
  return {
    turns,
    graded: graded.data,
    subjectId: thread.subject_id,
    language: languageOf(turns, fallback),
    until: messages.data.at(-1)?.created_at ?? null,
  };
}

const GERMAN_WORDS = /\b(der|die|das|und|ist|nicht|ich|ein|eine|warum|wie|was|mit|auf|den|es|wir|du|zu|kann|aber|dann|weil)\b/gi;
const ENGLISH_WORDS = /\b(the|and|is|not|i|a|why|how|what|with|on|it|we|you|to|can|but|then|because|of|that)\b/gi;

/** Notes are written in the language the tutor and the student really used. */
export function languageOf(turns: { text: string }[], fallback: "de" | "en"): "de" | "en" {
  const text = turns.map((turn) => turn.text).join(" ").slice(-20_000);
  const german = text.match(GERMAN_WORDS)?.length ?? 0;
  const english = text.match(ENGLISH_WORDS)?.length ?? 0;
  if (german + english < 10) return fallback;
  return german >= english ? "de" : "en";
}

async function loadExisting(userId: string) {
  const admin = createAdminClient();
  const [subjects, topics, notes] = await Promise.all([
    admin.from("subjects").select("id, name").eq("user_id", userId).order("name"),
    admin
      .from("topic_mastery")
      .select("subject_id, topic, score, correct_count, incorrect_count, session_count")
      .eq("user_id", userId)
      .order("last_practiced_at", { ascending: false })
      .limit(300),
    admin
      .from("study_notes")
      .select("id, subject_id, topic, type, content, occurrences, resolved, edited_at")
      .eq("user_id", userId)
      .order("updated_at", { ascending: false })
      .limit(1000),
  ]);
  const error = subjects.error ?? topics.error ?? notes.error;
  if (error) throw new Error(error.message);
  return {
    subjects: subjects.data ?? [],
    topics: (topics.data ?? []).map(
      (row): ExistingTopic => ({
        subjectId: row.subject_id,
        topic: row.topic,
        score: row.score,
        correct: row.correct_count,
        incorrect: row.incorrect_count,
        sessions: row.session_count,
      }),
    ),
    notes: (notes.data ?? []).map(
      (row): ExistingNote => ({
        id: row.id,
        subjectId: row.subject_id,
        topic: row.topic,
        type: row.type,
        content: row.content,
        occurrences: row.occurrences,
        resolved: row.resolved,
        edited: row.edited_at !== null,
      }),
    ),
  };
}

async function subjectIdFor(userId: string, name: string, chosen: string | null, subjects: { id: string; name: string }[]): Promise<string | null> {
  if (!name.trim()) return chosen;
  const known = matchSubject(name, subjects);
  if (known) return known.id;
  const id = await findOrCreateSubject(userId, name);
  if (id) subjects.push({ id, name });
  return id ?? chosen;
}

/** In a chat every graded answer is on record, so nobody has to guess. */
function gradedFor(topic: string, analysis: Analysis, graded: Conversation["graded"]): Pick<Finding, "quiz_correct" | "quiz_incorrect"> | null {
  if (graded.length === 0) return null;
  const key = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  const mine = analysis.topics.length === 1 ? graded : graded.filter((answer) => key(answer.topic) === key(topic));
  if (mine.length === 0) return null;
  const correct = mine.filter((answer) => answer.correct).length;
  return { quiz_correct: correct, quiz_incorrect: mine.length - correct };
}
