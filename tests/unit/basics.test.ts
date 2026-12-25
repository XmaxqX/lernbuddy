import { describe, expect, it } from "vitest";

import { negotiateLocale, safeTimeZone } from "@/i18n/config";
import { namespaces } from "@/i18n/messages";
import { addDays, daysUntil, localDate, zonedTimeToUtc } from "@/lib/dates";
import { safeNextPath } from "@/lib/safe-path";
import { pickCover } from "@/lib/subjects";

describe("language", () => {
  it.each([
    ["de-AT,de;q=0.9,en;q=0.8", "de"],
    ["en-US,en;q=0.9", "en"],
    ["fr-FR,fr;q=0.9,de;q=0.5,en;q=0.3", "de"],
    ["en;q=0.2,de;q=0.9", "de"],
    ["ru-RU,ru", "en"],
    [null, "de"],
  ])("%s -> %s", (header, locale) => expect(negotiateLocale(header)).toBe(locale));

  it("has the same placeholders in both languages", () => {
    // "=0 {today}" is one of the texts of a plural, not a placeholder.
    const placeholders = (text: string) => [...text.matchAll(/(?<!(?:=\d+|zero|one|two|few|many|other)\s*)\{(\w+)[,}]/g)].map((match) => match[1]).sort();
    for (const [name, { de, en }] of Object.entries(namespaces)) {
      for (const [key, german] of Object.entries(de) as [string, string][]) {
        const english = (en as Record<string, string>)[key];
        expect(english, `${name}.${key}`).toBeTruthy();
        expect(new Set(placeholders(english)), `${name}.${key}`).toEqual(new Set(placeholders(german)));
      }
    }
  });
});

describe("redirect targets", () => {
  it("stay on this site", () => {
    expect(safeNextPath("/chat?mode=quiz")).toBe("/chat?mode=quiz");
    for (const evil of ["https://evil.example", "//evil.example", "/\\evil.example", "javascript:alert(1)", "", null]) {
      expect(safeNextPath(evil)).toBe("/home");
    }
  });
});

describe("dates", () => {
  it("knows which day it is where the student lives", () => {
    const lateEvening = new Date("2027-01-10T23:30:00Z");
    expect(localDate(lateEvening, "Europe/Vienna")).toBe("2027-01-11");
    expect(localDate(lateEvening, "America/New_York")).toBe("2027-01-10");
  });

  it("counts days across a clock change", () => {
    expect(daysUntil("2027-03-29", "2027-03-27")).toBe(2);
    expect(addDays("2027-12-30", 3)).toBe("2028-01-02");
  });

  it("turns a wall clock into an instant, in summer and winter", () => {
    expect(zonedTimeToUtc("2027-01-11", "16:00", "Europe/Vienna").toISOString()).toBe("2027-01-11T15:00:00.000Z");
    expect(zonedTimeToUtc("2027-07-01", "16:00", "Europe/Vienna").toISOString()).toBe("2027-07-01T14:00:00.000Z");
    expect(zonedTimeToUtc("2027-03-28", "12:00", "Europe/Vienna").toISOString()).toBe("2027-03-28T10:00:00.000Z");
  });

  it("falls back on nonsense time zones", () => {
    expect(safeTimeZone("Mars/Olympus")).toBe("Europe/Vienna");
    expect(safeTimeZone("Asia/Dubai")).toBe("Asia/Dubai");
  });
});

describe("book covers", () => {
  it("uses the usual colour, then the least used one", () => {
    expect(pickCover("Mathematik", ["blue"])).toBe("blue");
    expect(pickCover("English", [])).toBe("yellow");
    expect(pickCover("Rechnungswesen", ["blue", "red"])).toBe("yellow");
  });
});
