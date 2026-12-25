import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { PlanView } from "@/components/plan/plan-view";
import { Page } from "@/components/shell/page";
import { loadCoachData } from "@/lib/coach/data";
import { suggest } from "@/lib/coach/suggestions";
import { listSubjects } from "@/lib/data/subjects";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("plan");
  return { title: t("title") };
}

export default async function PlanPage() {
  const [t, coach, subjects] = await Promise.all([getTranslations("plan"), loadCoachData(), listSubjects()]);
  return (
    <Page title={t("title")} intro={t("intro")}>
      <PlanView today={coach.today} exams={coach.exams} items={coach.items} suggestions={suggest(coach)} subjects={subjects} />
    </Page>
  );
}
