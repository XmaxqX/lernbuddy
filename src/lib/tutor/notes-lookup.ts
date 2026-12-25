import "server-only";

import { createAdminClient } from "../supabase/admin";

/**
 * The tutor's notes on demand, for the voice agent's tool. The knowledge profile
 * in the prompt is the short version; this has examples and open questions.
 */
export async function lookUpNotes(userId: string, topic?: string | null): Promise<string> {
  const admin = createAdminClient();
  const wanted = topic?.trim() ? `%${topic.trim().replace(/[\\%_]/g, "\\$&")}%` : null;

  let mastery = admin.from("topic_mastery").select("topic, score, trend, correct_count, incorrect_count").eq("user_id", userId);
  let notes = admin.from("study_notes").select("topic, type, content, example").eq("user_id", userId).eq("resolved", false);
  if (wanted) {
    mastery = mastery.ilike("topic", wanted);
    notes = notes.ilike("topic", wanted);
  } else {
    notes = notes.in("type", ["mistake", "open_question"]);
  }
  const [topics, rows] = await Promise.all([
    mastery.order("score").limit(wanted ? 5 : 8),
    notes.order("updated_at", { ascending: false }).limit(12),
  ]);
  if (topics.error) throw new Error(topics.error.message);
  if (rows.error) throw new Error(rows.error.message);

  const labels = { summary: "Covered", mistake: "Mistake", takeaway: "Takeaway", open_question: "Open question" } as const;
  const lines = [
    ...topics.data.map(
      (row) => `${row.topic}: mastery ${row.score}/100 (${row.trend}), ${row.correct_count} right and ${row.incorrect_count} wrong answers`,
    ),
    ...rows.data.map((row) => `${labels[row.type]}, ${row.topic}: ${row.content}${row.example ? ` Example: ${row.example}` : ""}`),
  ];
  if (lines.length === 0) return wanted ? "No notes about this topic yet." : "No notes yet.";
  return lines.join("\n").slice(0, 4000);
}
