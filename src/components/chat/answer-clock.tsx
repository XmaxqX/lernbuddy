"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { formatClock } from "@/lib/format-clock";

/** Exam drill: how long the student has been thinking about the current question. */
export function AnswerClock({ since }: { since: number }) {
  const t = useTranslations("chat");
  const [now, setNow] = useState(since);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [since]);
  return (
    <p role="timer" className="px-1 font-medium text-redpen tabular-nums">
      {t("answerTime", { time: formatClock((now - since) / 1000) })}
    </p>
  );
}
