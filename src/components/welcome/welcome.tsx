"use client";

import { ArrowLeft } from "lucide-react";
import { useRouter } from "next/navigation";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { type ReactNode, useEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";

import { finishWelcome } from "@/app/actions/welcome";
import { Chip, DayPicker, DEFAULT_TIME } from "@/components/coach/day-picker";
import { shortDay } from "@/components/coach/day-name";
import { ModeList } from "@/components/modes/mode-picker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { LearningMode } from "@/lib/tutor/modes";

import { Consent } from "./consent";
import { Cover } from "./cover";

const COMMON_SUBJECTS = {
  de: ["Mathematik", "Deutsch", "Englisch", "Physik", "Chemie", "Biologie", "Geschichte", "Geografie", "Informatik", "Französisch", "Latein", "Wirtschaft"],
  en: ["Maths", "English", "German", "Physics", "Chemistry", "Biology", "History", "Geography", "Computer science", "French", "Latin", "Economics"],
} as const;

const STEPS = 5;

interface WelcomeProps {
  consented: boolean;
  minAge: number;
  name: string | null;
}

/** First login: consent, then five short questions that can all be skipped. */
export function Welcome({ consented, minAge, name: initialName }: WelcomeProps) {
  const t = useTranslations("welcome");
  const common = useTranslations("common");
  const coach = useTranslations("coach");
  const format = useFormatter();
  const locale = useLocale();
  const router = useRouter();
  const [step, setStep] = useState(consented ? 1 : 0);
  const [saving, startSaving] = useTransition();

  const [name, setName] = useState(initialName ?? "");
  const [level, setLevel] = useState("");
  const [subjects, setSubjects] = useState<string[]>([]);
  const [otherSubject, setOtherSubject] = useState("");
  const [goal, setGoal] = useState("");
  const [examTitle, setExamTitle] = useState("");
  const [examSubject, setExamSubject] = useState<string | null>(null);
  const [examDate, setExamDate] = useState<string | null>(null);
  const [studyDate, setStudyDate] = useState<string | null>(null);
  const [studyTime, setStudyTime] = useState(DEFAULT_TIME);
  const [mode, setMode] = useState<LearningMode>("socratic");
  const [language, setLanguage] = useState<"de" | "en">(locale === "en" ? "en" : "de");

  const offered = [...new Set([...COMMON_SUBJECTS[locale === "en" ? "en" : "de"], ...subjects])];

  // Every step starts at the top, with its heading in focus for screen readers.
  const heading = useRef<HTMLHeadingElement>(null);
  const shown = useRef(step);
  useEffect(() => {
    if (shown.current === step) return;
    shown.current = step;
    window.scrollTo({ top: 0 });
    heading.current?.focus({ preventScroll: true });
  }, [step]);

  function finish() {
    startSaving(async () => {
      const result = await finishWelcome({
        name,
        level,
        subjects,
        goal,
        exam: { title: examTitle, subject: examSubject ?? "", date: examDate },
        study: { date: studyDate, time: studyDate ? studyTime : null },
        mode,
        language,
      }).catch(() => ({ ok: false }));
      if (!result.ok) {
        toast.error(t("failed"));
        return;
      }
      window.scrollTo({ top: 0 });
      router.replace("/home");
    });
  }

  function addOther() {
    const subject = otherSubject.trim();
    if (!subject) return;
    setSubjects((list) => (list.some((item) => item.toLowerCase() === subject.toLowerCase()) ? list : [...list, subject]));
    setOtherSubject("");
  }

  if (step === 0) return <Consent minAge={minAge} onDone={() => setStep(1)} />;

  const title = (text: string) => (
    <h1 ref={heading} tabIndex={-1} className="text-3xl font-bold tracking-tight outline-none">
      {text}
    </h1>
  );
  const pages: ReactNode[] = [
    <div key="about" className="flex flex-col gap-5">
      {title(t("aboutTitle"))}
      <Field label={t("name")}>{(id) => <Input id={id} value={name} maxLength={80} autoComplete="given-name" onChange={(event) => setName(event.target.value)} />}</Field>
      <Field label={t("level")} note={t("optional")}>
        {(id) => <Input id={id} value={level} maxLength={80} placeholder={t("levelPlaceholder")} onChange={(event) => setLevel(event.target.value)} />}
      </Field>
      <fieldset>
        <legend className="mb-1.5 font-medium">{t("subjects")}</legend>
        <div className="flex flex-wrap gap-2">
          {offered.map((subject) => (
            <Chip
              key={subject}
              type="checkbox"
              name="subjects"
              checked={subjects.includes(subject)}
              onChange={() => setSubjects((list) => (list.includes(subject) ? list.filter((item) => item !== subject) : [...list, subject]))}
            >
              {subject}
            </Chip>
          ))}
        </div>
        <div className="mt-3 flex gap-2">
          <Input
            aria-label={t("otherSubject")}
            placeholder={t("otherSubject")}
            value={otherSubject}
            maxLength={60}
            onChange={(event) => setOtherSubject(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== "Enter") return;
              event.preventDefault();
              addOther();
            }}
          />
          <Button type="button" variant="outline" disabled={!otherSubject.trim()} onClick={addOther}>
            {t("addSubject")}
          </Button>
        </div>
      </fieldset>
    </div>,

    <div key="goal" className="flex flex-col gap-4">
      {title(t("goalTitle"))}
      <p className="leading-relaxed text-muted-foreground">{t("goalHint")}</p>
      <Input aria-label={t("goalTitle")} placeholder={t("goalPlaceholder")} value={goal} maxLength={200} onChange={(event) => setGoal(event.target.value)} />
    </div>,

    <div key="exam" className="flex flex-col gap-5">
      {title(t("examTitle"))}
      <p className="-mt-1 leading-relaxed text-muted-foreground">{t("examHint")}</p>
      <Field label={t("examDate")}>
        {(id) => <Input id={id} type="date" value={examDate ?? ""} onChange={(event) => setExamDate(event.target.value || null)} className="w-48" />}
      </Field>
      {examDate ? (
        <>
          <Field label={coach("exam")} note={t("optional")}>
            {(id) => <Input id={id} value={examTitle} maxLength={120} placeholder={coach("examPlaceholder")} onChange={(event) => setExamTitle(event.target.value)} />}
          </Field>
          <fieldset>
            <legend className="mb-1.5 font-medium">{t("examSubject")}</legend>
            <div className="flex flex-wrap gap-2">
              {(subjects.length > 0 ? subjects : offered).map((subject) => (
                <Chip key={subject} name="exam-subject" checked={examSubject === subject} onChange={() => setExamSubject(subject)}>
                  {subject}
                </Chip>
              ))}
            </div>
          </fieldset>
        </>
      ) : null}
    </div>,

    <div key="study" className="flex flex-col gap-5">
      {title(t("studyTitle"))}
      <p className="-mt-1 leading-relaxed text-muted-foreground">{t("studyHint")}</p>
      <DayPicker date={studyDate} time={studyTime} onDate={setStudyDate} onTime={setStudyTime} />
    </div>,

    <div key="style" className="flex flex-col gap-5">
      {title(t("styleTitle"))}
      <p className="-mt-1 leading-relaxed text-muted-foreground">{t("styleHint")}</p>
      <div className="-mx-4 md:mx-0">
        <ModeList value={mode} onChange={setMode} />
      </div>
      <fieldset>
        <legend className="mb-1.5 font-medium">{t("tutorLanguage")}</legend>
        <div className="flex gap-2">
          <Chip name="tutor-language" checked={language === "de"} onChange={() => setLanguage("de")}>
            Deutsch
          </Chip>
          <Chip name="tutor-language" checked={language === "en"} onChange={() => setLanguage("en")}>
            English
          </Chip>
        </div>
      </fieldset>
    </div>,
  ];

  const last = step === STEPS;
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (last) finish();
        else setStep(step + 1);
      }}
    >
      {step < STEPS ? (
        <Cover
          className="mb-7"
          lines={[
            { label: t("labelName"), value: name },
            { label: t("labelLevel"), value: level },
            { label: t("labelSubjects"), value: subjects.join(", ") },
            ...(step === 3 ? [{ label: t("labelExam"), value: examDate ? `${examTitle || examSubject || ""} ${shortDay(examDate, format)}`.trim() : "" }] : []),
          ]}
        />
      ) : null}

      {pages[step - 1]}

      <div className="mt-8 flex items-center gap-2">
        {step > 1 ? (
          <Button type="button" variant="outline" size="lg" className="px-4" aria-label={common("back")} onClick={() => setStep(step - 1)}>
            <ArrowLeft aria-hidden className="size-5" />
          </Button>
        ) : null}
        <Button type="submit" size="lg" className="flex-1" disabled={saving}>
          {last ? t("finish") : common("next")}
        </Button>
      </div>
      <div className="mt-4 flex items-center justify-between text-muted-foreground">
        <p>{t("step", { step: String(step), total: String(STEPS) })}</p>
        <Button type="button" variant="ghost" disabled={saving} onClick={finish}>
          {t("skipAll")}
        </Button>
      </div>
    </form>
  );
}

function Field({ label, note, children }: { label: string; note?: string; children: (id: string) => ReactNode }) {
  const id = `welcome-${label.replace(/\W+/g, "-")}`;
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>
        {label}
        {note ? <span className="font-normal text-muted-foreground">({note})</span> : null}
      </Label>
      {children(id)}
    </div>
  );
}
