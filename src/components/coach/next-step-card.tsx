import { Phone } from "lucide-react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";

import { SubjectTag } from "@/components/subjects/subject-tag";
import { Button } from "@/components/ui/button";
import type { NextStep } from "@/lib/coach/next-step";
import type { Subject } from "@/lib/subjects";

import { dayName } from "./day-name";

interface NextStepCardProps {
  name: string | null;
  step: NextStep | null;
  today: string;
  subjects: Subject[];
}

/** The tutor's greeting with one concrete thing to do. The sentence is the headline. */
export function NextStepCard({ name, step, today, subjects }: NextStepCardProps) {
  const t = useTranslations("coach");
  const format = useFormatter();
  const hello = name ? t("greeting", { name }) : t("greetingNoName");
  if (!step) {
    return (
      <div>
        <h1 className="text-3xl leading-tight font-bold tracking-tight md:text-4xl">{hello}</h1>
        <p className="mt-3 max-w-xl text-xl leading-relaxed">{t("firstTime")}</p>
      </div>
    );
  }

  const { topic, date, time, reason, exam, mode } = step;
  const mark = (chunks: React.ReactNode) => <span className="marked -mx-1 px-1">{chunks}</span>;
  const planned = reason === "planned" && date !== null;
  const headline =
    planned && date > today
      ? t.rich("upcoming", { topic, mark, when: `${dayName(date, today, t, format)}${time ? ` ${t("at", { time })}` : ""}` })
      : planned && date < today
        ? t.rich("overdue", { topic, mark })
        : t.rich("next", { topic, mark });
  const why = exam
    ? t("nextExam", { exam: exam.title, when: dayName(exam.date, today, t, format) })
    : reason === "weak" || reason === "mistake" || reason === "review"
      ? t(`reason_${reason}`)
      : null;
  const subject = subjects.find((item) => item.id === step.subjectId);
  const preset = { mode, topic, ...(step.subjectId ? { subject: step.subjectId } : {}) };

  return (
    <div>
      <h1 className="text-3xl leading-[1.3] font-bold tracking-tight md:text-4xl md:leading-[1.25]">
        {hello} {headline}
      </h1>
      <p className="mt-3 max-w-xl text-xl leading-relaxed">
        {why ? `${why} ` : null}
        {t(`offer_${mode}`)}
      </p>
      {subject ? <SubjectTag subject={subject} className="mt-2 text-muted-foreground" /> : null}
      <div className="mt-5 flex flex-wrap gap-2">
        <Button asChild size="lg">
          <Link href={`/chat?${new URLSearchParams({ ...preset, text: t(`ask_${mode}`, { topic }) })}`}>{t(`start_${mode}`)}</Link>
        </Button>
        <Button asChild size="lg" variant="outline">
          <Link href={`/call?${new URLSearchParams(preset)}`}>
            <Phone aria-hidden className="size-5" />
            {t("call")}
          </Link>
        </Button>
      </div>
    </div>
  );
}
