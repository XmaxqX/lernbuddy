import "server-only";

import { cache } from "react";

import { getProfile } from "../data/profile";
import { localDate } from "../dates";
import { createClient } from "../supabase/server";
import type { CoachData } from "./types";

const timeIn = (timezone: string) => new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: timezone });

/** Everything the coach looks at, for the signed-in student. Cached per request. */
export const loadCoachData = cache(async (): Promise<CoachData> => {
  const [profile, supabase] = await Promise.all([getProfile(), createClient()]);
  const today = localDate(new Date(), profile.timezone);
  const day = (value: string) => localDate(new Date(value), profile.timezone);
  const clock = timeIn(profile.timezone);

  const [topics, mistakes, exams, items] = await Promise.all([
    supabase.from("topic_mastery").select("subject_id, topic, score, trend, last_practiced_at").limit(500),
    supabase.from("study_notes").select("subject_id, topic, occurrences").eq("type", "mistake").eq("resolved", false).limit(500),
    supabase.from("exams").select("id, title, subject_id, exam_date").gte("exam_date", today).order("exam_date").limit(50),
    supabase
      .from("study_plan_items")
      .select("id, topic, subject_id, exam_id, planned_at, status, updated_at")
      .order("planned_at", { ascending: true, nullsFirst: false })
      .limit(300),
  ]);
  const error = topics.error ?? mistakes.error ?? exams.error ?? items.error;
  if (error) throw error;

  return {
    today,
    topics: (topics.data ?? []).map((row) => ({
      subjectId: row.subject_id,
      topic: row.topic,
      score: row.score,
      trend: row.trend,
      lastPracticed: day(row.last_practiced_at),
    })),
    mistakes: (mistakes.data ?? []).map((row) => ({ subjectId: row.subject_id, topic: row.topic, occurrences: row.occurrences })),
    exams: (exams.data ?? []).map((row) => ({ id: row.id, title: row.title, subjectId: row.subject_id, date: row.exam_date })),
    items: (items.data ?? []).map((row) => ({
      id: row.id,
      topic: row.topic,
      subjectId: row.subject_id,
      examId: row.exam_id,
      date: row.planned_at ? day(row.planned_at) : null,
      time: row.planned_at ? clock.format(new Date(row.planned_at)) : null,
      status: row.status,
      updated: day(row.updated_at),
    })),
  };
});
