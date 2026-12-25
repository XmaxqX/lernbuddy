import type { Locale } from "./config";

/** Short dates for the margin: "3.1." in German. In English 1/3 could be either of two days, so the month gets its name. */
export function getFormats(locale: Locale) {
  const dayMonth = { day: "numeric", month: locale === "de" ? "numeric" : "short" } as const;
  return {
    dateTime: { dayMonth, weekdayDayMonth: { weekday: "short", ...dayMonth } },
  } as const;
}

export type AppFormats = ReturnType<typeof getFormats>;
