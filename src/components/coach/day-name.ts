import type { useFormatter, useTranslations } from "next-intl";

import { daysUntil } from "@/lib/dates";

/** A calendar day as a Date that no time zone can shift. Format it with timeZone "UTC". */
export function dayDate(date: string): Date {
  return new Date(`${date}T12:00:00Z`);
}

/** "heute", "morgen", "am Freitag", "am 24. Jänner". For the middle of a sentence. */
export function dayName(date: string, today: string, t: ReturnType<typeof useTranslations<"coach">>, format: ReturnType<typeof useFormatter>): string {
  const days = daysUntil(date, today);
  if (days === 0) return t("today");
  if (days === 1) return t("tomorrow");
  if (days === -1) return t("yesterday");
  return t("onDay", {
    day: format.dateTime(dayDate(date), days > 1 && days < 7 ? { weekday: "long", timeZone: "UTC" } : { day: "numeric", month: "long", timeZone: "UTC" }),
  });
}

/** For the narrow margin: "Fr., 15.1." or "Fri, Jan 15", only breaking after the comma. */
export function shortDay(date: string, format: ReturnType<typeof useFormatter>): string {
  return format.dateTime(dayDate(date), "weekdayDayMonth", { timeZone: "UTC" }).replace(/([^,]) /g, "$1\u00a0");
}
