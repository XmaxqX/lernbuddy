import { readFileSync } from "node:fs";

import { PDFDocument, StandardFonts } from "@cantoo/pdf-lib";
import sharp from "sharp";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { isReliable } from "@/lib/documents/ocr";
import { parseDocument } from "@/lib/documents/parse";
import { FILE_TYPES, type ReadPages } from "@/lib/documents/types";

const asked = vi.hoisted(() => ({ pages: 0, answer: (): string | Error => "Handschrift, vom Modell gelesen" }));
vi.mock("@/lib/documents/vision", () => ({
  transcribePage: async () => {
    asked.pages += 1;
    const answer = asked.answer();
    if (answer instanceof Error) throw answer;
    return answer;
  },
}));

/** A page of a printed book, as a scanner would see it. */
async function printedPage() {
  const lines = [
    "Die Zellatmung ist der Abbau von Glucose unter Verbrauch von Sauerstoff.",
    "Sie findet zum größten Teil in den Mitochondrien statt. Dabei entstehen",
    "Kohlendioxid, Wasser und Energie in Form von ATP. Ohne Sauerstoff stoppt",
    "die Atmungskette, und die Zelle weicht auf die Gärung aus.",
  ];
  const text = lines.map((line, index) => `<text x="110" y="${180 + index * 56}">${line}</text>`).join("");
  return sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1400" height="900"><rect width="1400" height="900" fill="#fff"/><g font-family="Liberation Serif, DejaVu Serif, serif" font-size="36" fill="#111">${text}</g></svg>`))
    .jpeg({ quality: 88 })
    .toBuffer();
}
const scribble = () =>
  sharp(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="900" height="1200"><rect width="900" height="1200" fill="#fff"/><path d="M80 200 q60 -90 120 0 t120 0 t120 0 M90 420 q30 80 90 10 t140 -20 t120 60" stroke="#223" stroke-width="7" fill="none"/></svg>'))
    .jpeg()
    .toBuffer();
const blank = () => sharp({ create: { width: 900, height: 1200, channels: 3, background: "#fff" } }).jpeg().toBuffer();

async function scan(...images: Buffer[]) {
  const pdf = await PDFDocument.create();
  for (const image of images) {
    const picture = await pdf.embedJpg(image);
    const page = pdf.addPage([595, 842]);
    const scale = Math.min(595 / picture.width, 842 / picture.height);
    page.drawImage(picture, { x: 0, y: 842 - picture.height * scale, width: picture.width * scale, height: picture.height * scale });
  }
  return pdf;
}

function read(bytes: Uint8Array, options: Partial<Parameters<typeof parseDocument>[0]> = {}) {
  const saved: ReadPages[] = [];
  const result = parseDocument({
    bytes,
    mime: FILE_TYPES.pdf,
    userId: "u",
    documentId: "d",
    known: {},
    pageCount: null,
    save: async (pages) => void saved.push(pages),
    lastTry: false,
    ...options,
  });
  return { result, saved };
}

beforeEach(() => {
  asked.pages = 0;
  asked.answer = () => "Handschrift, vom Modell gelesen";
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

describe("reading scans", () => {
  it("reads print without a model, and only shows it what is hard to read", async () => {
    const pdf = await scan(await printedPage(), await scribble(), await blank());
    const page = pdf.addPage([595, 842]);
    page.drawText("Diese Seite kommt direkt aus einem Textprogramm und enthält genug Text.", { x: 40, y: 700, size: 12, font: await pdf.embedFont(StandardFonts.Helvetica) });
    const { result, saved } = read(await pdf.save());
    const { pages, pageCount, truncated } = await result;
    expect(pageCount).toBe(4);
    expect(truncated).toBe(false);
    expect(pages[0].text).toContain("größten Teil in den Mitochondrien");
    expect(pages[1].text).toBe("Handschrift, vom Modell gelesen");
    expect(pages.map(({ page }) => page)).toEqual([1, 2, 4]); // the blank one is gone
    expect(asked.pages).toBe(1);
    expect(Object.keys(saved.at(-1)!)).toEqual(expect.arrayContaining(["1", "2", "3", "4"]));
  }, 60_000);

  it("goes on where an earlier attempt stopped", async () => {
    const bytes = await (await scan(await scribble(), await scribble())).save();
    asked.answer = () => (asked.pages === 1 ? "Seite eins, gerade noch geschafft" : new Error("busy"));
    const first = read(bytes);
    await expect(first.result).rejects.toThrow("busy");
    const known = first.saved.at(-1)!;
    expect(Object.values(known)).toEqual(["Seite eins, gerade noch geschafft"]);

    asked.pages = 0;
    asked.answer = () => "Der Rest beim zweiten Mal";
    const { pages } = await read(bytes, { known }).result;
    expect(asked.pages).toBe(1);
    expect(pages.map((page) => page.text).sort()).toEqual(["Der Rest beim zweiten Mal", "Seite eins, gerade noch geschafft"]);
  }, 60_000);

  it("keeps what it has when the last attempt fails, too", async () => {
    const bytes = await (await scan(await printedPage(), await scribble())).save();
    asked.answer = () => new Error("busy");
    const { pages, truncated } = await read(bytes, { lastTry: true }).result;
    expect(truncated).toBe(true);
    expect(pages.map(({ page }) => page)).toEqual([1]);
    await expect(read(await (await scan(await scribble())).save(), { lastTry: true }).result).rejects.toThrow("busy");
  }, 60_000);

  it("doesn't even open a PDF the browser has read completely", async () => {
    const known = { 1: "Der Text der ersten Seite kommt aus dem Browser.", 2: "Und der Text der zweiten Seite auch." };
    const broken = new TextEncoder().encode("%PDF-1.7 only the header is checked");
    expect((await read(broken, { known, pageCount: 2 }).result).pages.map((page) => page.text)).toEqual(Object.values(known));
    await expect(read(new TextEncoder().encode("<html>"), { known, pageCount: 2 }).result).rejects.toMatchObject({ code: "wrong_type" });
  });
});

describe("trusting the free text recognition", () => {
  // Values measured on test pages: clean print, a neat exercise book, a photo with shadows; and a page with a few words only.
  it.each([
    [{ confidence: 94, words: 86, doubtful: 0 }, true],
    [{ confidence: 89, words: 18, doubtful: 0 }, true],
    [{ confidence: 73, words: 89, doubtful: 23 }, false],
    [{ confidence: 95, words: 3, doubtful: 0 }, false],
  ])("%o", (measured, expected) => {
    expect(isReliable({ text: "Text", ...measured })).toBe(expected);
  });
  it("leaves formulas to a model", () => {
    expect(isReliable({ text: "X2+px+q=0. Beispiel: x2 - 6x + 5 = 0", confidence: 93, words: 40, doubtful: 1 })).toBe(false);
  });
});

it("ships the language files that text recognition needs", () => {
  for (const code of ["deu", "eng"]) {
    expect(readFileSync(`node_modules/@tesseract.js-data/${code}/4.0.0_best_int/${code}.traineddata.gz`).length).toBeGreaterThan(1_000_000);
  }
});
