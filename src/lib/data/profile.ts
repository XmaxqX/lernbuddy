import "server-only";

import { redirect } from "next/navigation";
import { cache } from "react";

import { requireUser } from "../auth";
import { createClient } from "../supabase/server";
import type { LearningMode } from "../tutor/modes";

export interface Profile {
  id: string;
  name: string | null;
  schoolLevel: string | null;
  learningGoal: string | null;
  tutorLanguage: "de" | "en";
  preferredMode: LearningMode;
  timezone: string;
  consentAt: string | null;
  onboardedAt: string | null;
  coachSnooze: Record<string, string>;
}

export const getProfile = cache(async (): Promise<Profile> => {
  const user = await requireUser();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("profiles")
    .select(
      "id, display_name, school_level, learning_goal, tutor_language, preferred_mode, timezone, consent_at, onboarded_at, coach_snooze",
    )
    .eq("id", user.id)
    .maybeSingle();
  if (error) throw error;
  // A valid cookie of an account that has been deleted since.
  if (!data) redirect("/auth/signout");
  return {
    id: data.id,
    name: data.display_name,
    schoolLevel: data.school_level,
    learningGoal: data.learning_goal,
    tutorLanguage: data.tutor_language === "en" ? "en" : "de",
    preferredMode: data.preferred_mode,
    timezone: data.timezone,
    consentAt: data.consent_at,
    onboardedAt: data.onboarded_at,
    coachSnooze: (data.coach_snooze ?? {}) as Record<string, string>,
  };
});
