"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useId, useState, useTransition } from "react";
import { toast } from "sonner";

import { answerCoach, snoozeCoach } from "@/app/actions/plan";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { CoachQuestion as Question } from "@/lib/coach/types";
import type { Subject } from "@/lib/subjects";

import { Chip, DayPicker, DEFAULT_TIME } from "./day-picker";

interface CoachQuestionProps {
  /** Fixed for as long as the page is open: an answer must not be followed by the next question. */
  question: Question;
  subjects: Subject[];
  /** What the tutor would suggest, already filled in. */
  topic?: string;
  subjectId?: string | null;
}

/** One planning question with a red question mark in the margin. "Not now" is a full answer. */
export function CoachQuestion({ question: initialQuestion, subjects, topic: suggestedTopic = "", subjectId = null }: CoachQuestionProps) {
  const [question] = useState(initialQuestion);
  const t = useTranslations("coach");
  const errors = useTranslations("errors");
  const router = useRouter();
  const id = useId();
  const [topic, setTopic] = useState(suggestedTopic);
  const [examTitle, setExamTitle] = useState("");
  const [examDate, setExamDate] = useState<string | null>(null);
  const [subject, setSubject] = useState<string | null>(subjects.find((item) => item.id === subjectId)?.name ?? null);
  const [date, setDate] = useState<string | null>(null);
  const [time, setTime] = useState(DEFAULT_TIME);
  const [problem, setProblem] = useState<string | null>(null);
  const [gone, setGone] = useState(false);
  const [pending, startTransition] = useTransition();
  const exam = question === "exam";

  if (gone) return null;

  function save() {
    if (exam ? !examDate : question === "study_time" && !date) return setProblem(t("dateMissing"));
    if (!exam && !topic.trim()) return setProblem(t("topicMissing"));
    setProblem(null);
    startTransition(async () => {
      const result = await answerCoach({
        subject,
        topic: exam ? null : topic,
        examTitle: exam ? examTitle : null,
        examDate: exam ? examDate : null,
        date: exam ? null : date,
        time: exam || !date ? null : time,
      }).catch(() => ({ ok: false }));
      if (!result.ok) return setProblem(errors("unknown"));
      toast(t(exam ? "savedExam" : "saved"));
      setGone(true);
      router.refresh();
    });
  }

  return (
    <section aria-labelledby={`${id}-title`} className="sheet -mx-4 mt-8 border-y md:mx-0 md:border-x">
      <div className="sheet-row">
        <span aria-hidden className="pt-4 pr-3.5 text-right font-heading text-4xl leading-none font-bold text-redpen">
          ?
        </span>
        <form
          className="flex min-w-0 flex-col gap-4 py-4 pr-4 pl-4"
          onSubmit={(event) => {
            event.preventDefault();
            save();
          }}
        >
          <h2 id={`${id}-title`} className="text-xl font-semibold">
            {t(`question_${question}`)}
          </h2>

          {exam ? (
            <>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor={`${id}-exam-date`}>{t("date")}</Label>
                <Input id={`${id}-exam-date`} type="date" value={examDate ?? ""} onChange={(event) => setExamDate(event.target.value || null)} className="w-44" />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor={`${id}-exam`}>{t("exam")}</Label>
                <Input id={`${id}-exam`} value={examTitle} maxLength={120} placeholder={t("examPlaceholder")} onChange={(event) => setExamTitle(event.target.value)} />
              </div>
            </>
          ) : (
            <>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor={`${id}-topic`}>{t("topic")}</Label>
                <Input id={`${id}-topic`} value={topic} maxLength={200} onChange={(event) => setTopic(event.target.value)} />
              </div>
              <DayPicker date={date} time={time} onDate={setDate} onTime={setTime} />
            </>
          )}

          {subjects.length > 0 && (exam || !subjectId) ? (
            <fieldset>
              <legend className="mb-1.5 font-medium">{t("subject")}</legend>
              <div className="flex flex-wrap gap-2">
                {subjects.map((item) => (
                  <Chip key={item.id} name={`${id}-subject`} checked={subject === item.name} onChange={() => setSubject(item.name)}>
                    {item.name}
                  </Chip>
                ))}
              </div>
            </fieldset>
          ) : null}

          {problem ? (
            <p role="alert" className="text-redpen">
              {problem}
            </p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={pending}>
              {t(exam ? "saveExam" : "addToPlan")}
            </Button>
            <Button
              type="button"
              variant="ghost"
              disabled={pending}
              onClick={() => {
                setGone(true);
                void snoozeCoach(question);
              }}
            >
              {t("notNow")}
            </Button>
          </div>
        </form>
      </div>
    </section>
  );
}
