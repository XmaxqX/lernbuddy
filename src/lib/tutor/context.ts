import "server-only";

import { daysUntil, localDate } from "../dates";
import { createAdminClient } from "../supabase/admin";
import type { MaterialContext, StudentContext } from "./prompt";

/** Everything the tutor should know about a student before the first word. */
export async function loadStudentContext(userId: string): Promise<StudentContext> {
  const admin = createAdminClient();
  const { data: profile, error } = await admin
    .from("profiles")
    .select("display_name, school_level, learning_goal, tutor_language, timezone, knowledge_summary")
    .eq("id", userId)
    .single();
  if (error) throw new Error(error.message);

  const now = new Date();
  const today = localDate(now, profile.timezone);
  const { data: exams, error: examsError } = await admin
    .from("exams")
    .select("title, exam_date, subjects(name)")
    .eq("user_id", userId)
    .gte("exam_date", today)
    .order("exam_date")
    .limit(5);
  if (examsError) throw new Error(examsError.message);

  return {
    name: profile.display_name,
    schoolLevel: profile.school_level,
    learningGoal: profile.learning_goal,
    language: profile.tutor_language === "en" ? "en" : "de",
    knowledgeSummary: profile.knowledge_summary,
    today: `${new Intl.DateTimeFormat("en-GB", { dateStyle: "full", timeZone: profile.timezone }).format(now)} (${today})`,
    exams: exams.map((exam) => ({
      title: exam.title,
      subject: exam.subjects?.name ?? null,
      date: exam.exam_date,
      inDays: daysUntil(exam.exam_date, today),
    })),
  };
}

export async function loadMaterialContext(userId: string, documentIds: string[]): Promise<MaterialContext> {
  if (documentIds.length === 0) return { documents: [] };
  const { data, error } = await createAdminClient()
    .from("documents")
    .select("id, name, topic, summary")
    .eq("user_id", userId)
    .eq("status", "ready")
    .in("id", documentIds.slice(0, 20));
  if (error) throw new Error(error.message);
  return { documents: data };
}
