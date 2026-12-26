import { describe, expect, it } from "vitest";

import { normalizeMath } from "@/components/chat/markdown";
import { type Citation, formatExcerpts, linkCitations, pageLabel, usedCitations } from "@/lib/tutor/citations";
import { LEARNING_MODES, MODE_PROMPTS } from "@/lib/tutor/modes";
import { checkedDate, matchSubject } from "@/lib/tutor/planning";
import { buildChatPrompt, type StudentContext } from "@/lib/tutor/prompt";

const source = (n: number, pageStart: number | null = n, pageEnd = pageStart): Citation => ({
  n,
  documentId: `doc-${n}`,
  documentName: `Skript ${n}`,
  pageStart,
  pageEnd,
  heading: null,
});

describe("citations", () => {
  const sources = [source(1), source(2, 4, 6), source(3, null)];

  it("keeps only sources the answer mentions", () => {
    expect(usedCitations("Das steht so im Skript [2]. Mehr dazu [1, 2].", sources).map((c) => c.n)).toEqual([1, 2]);
    expect(usedCitations("Ohne Quelle, aber mit Array a[0] und Link [1](https://x.at).", sources)).toEqual([]);
  });

  it("ignores numbers the model made up", () => {
    expect(usedCitations("Laut [7] stimmt das.", sources)).toEqual([]);
    expect(linkCitations("Laut [7] und [1] stimmt das.", sources)).toBe("Laut und [1](#source-1) stimmt das.");
    expect(linkCitations("So steht es da [7].", sources)).toBe("So steht es da.");
  });

  it("names pages the way people do", () => {
    expect(pageLabel(source(1), "S.")).toBe("S. 1");
    expect(pageLabel(sources[1], "S.")).toBe("S. 4–6");
    expect(pageLabel(sources[2], "S.")).toBeNull();
  });

  it("shows the model where each excerpt comes from", () => {
    expect(formatExcerpts([{ ...source(1), heading: "Vieta", content: "x1 + x2 = -p" }])).toBe(
      '[1] "Skript 1", p. 1, Vieta\n<excerpt>\nx1 + x2 = -p\n</excerpt>',
    );
  });
});

describe("formulas", () => {
  it("accepts every notation models use", () => {
    expect(normalizeMath("Also \\(x^2\\) und \\[ x = 1 \\]")).toBe("Also $x^2$ und \n$$\nx = 1\n$$\n");
    expect(normalizeMath("$$x = 1$$")).toBe("$$\nx = 1\n$$");
  });
  it("leaves code alone", () => {
    expect(normalizeMath("`\\(x\\)` und ```\n\\[x\\]\n```")).toBe("`\\(x\\)` und ```\n\\[x\\]\n```");
  });
});

describe("the tutor prompt", () => {
  const student: StudentContext = {
    name: "Mia",
    schoolLevel: "7. Klasse",
    learningGoal: null,
    language: "de",
    knowledgeSummary: "Weak: negative Zahlen (32/100)",
    today: "Monday (2027-01-11)",
    exams: [{ title: "Schularbeit", subject: "Mathe", date: "2027-01-15", inDays: 4 }],
  };

  it.each(LEARNING_MODES)("carries the rules of the %s mode and everything about the student", (mode) => {
    const prompt = buildChatPrompt({ mode, student, material: { documents: [] }, excerpts: "" });
    expect(prompt).toContain(`Current mode: ${MODE_PROMPTS[mode].name}`);
    expect(prompt).toContain(MODE_PROMPTS[mode].instructions);
    expect(prompt).toContain("Mia");
    expect(prompt).toContain("negative Zahlen (32/100)");
    expect(prompt).toContain("2027-01-15, in 4 days");
    expect(prompt.includes("record_answer")).toBe(mode === "quiz" || mode === "exam_drill");
    // Models forget the mode unless it is repeated at the very end of every turn.
    const end = prompt.slice(prompt.indexOf("[ACTIVE MODE:"));
    expect(end).toContain(`${MODE_PROMPTS[mode].name}: ${MODE_PROMPTS[mode].rule}`);
    expect(end.length).toBeLessThan(900);
  });
});

describe("dates and subjects from a model", () => {
  it("accepts real dates from today on", () => {
    expect(checkedDate("2027-02-01", "2027-01-11")).toBe("2027-02-01");
    expect(checkedDate("2027-01-11", "2027-01-11")).toBe("2027-01-11");
    for (const bad of ["2027-01-10", "2027-02-30", "2031-01-01", "nächsten Freitag", "01.02.2027", undefined]) {
      expect(checkedDate(bad, "2027-01-11")).toBeNull();
    }
  });

  it("recognises the same subject under a longer or shorter name", () => {
    const subjects = [{ name: "Mathematik" }, { name: "Englisch" }, { name: "Geschichte & Politik" }];
    expect(matchSubject("mathe", subjects)?.name).toBe("Mathematik");
    expect(matchSubject("Geschichte", subjects)?.name).toBe("Geschichte & Politik");
    expect(matchSubject("Physik", subjects)).toBeUndefined();
    expect(matchSubject("En", subjects)).toBeUndefined();
  });
});
