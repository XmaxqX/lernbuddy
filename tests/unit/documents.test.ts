import { PDFDocument, StandardFonts } from "@cantoo/pdf-lib";
import { strToU8, zipSync } from "fflate";
import { describe, expect, it } from "vitest";

import { chunkPages, CHUNK_MAX, estimateTokens } from "@/lib/documents/chunk";
import { cleanPages, tidyText } from "@/lib/documents/clean";
import { parseDocx } from "@/lib/documents/docx";
import { readPdf } from "@/lib/documents/pdf";
import { parsePptx } from "@/lib/documents/pptx";
import { matchesType, sniffKind } from "@/lib/documents/sniff";
import { FILE_TYPES } from "@/lib/documents/types";
import { splitPages } from "@/lib/documents/vision";

const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math"';

function docx(body: string) {
  return zipSync({
    "[Content_Types].xml": strToU8(
      '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
    ),
    "_rels/.rels": strToU8(
      '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
    ),
    "word/document.xml": strToU8(`<?xml version="1.0"?><w:document ${W}><w:body>${body}</w:body></w:document>`),
  });
}

describe("telling files apart", () => {
  it("goes by content, not by name", () => {
    expect(sniffKind(strToU8("%PDF-1.7 ..."))).toBe("pdf");
    expect(sniffKind(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe("jpeg");
    expect(sniffKind(strToU8("\0\0\0\x18ftypheic\0\0\0\0"))).toBe("heic");
    expect(sniffKind(strToU8("Übung 3: Löse die Gleichung"))).toBe("text");
    expect(sniffKind(new Uint8Array([0x4d, 0x5a, 0, 0, 3]))).toBe("unknown"); // an .exe
  });

  it("rejects a file that isn't what it claims", () => {
    expect(matchesType(strToU8("<html>hello</html>"), FILE_TYPES.pdf)).toBe(false);
    expect(matchesType(new Uint8Array([0x4d, 0x5a, 0, 0]), FILE_TYPES.png)).toBe(false);
    expect(matchesType(new Uint8Array([0xff, 0xd8, 0xff]), FILE_TYPES.heic)).toBe(true); // renamed photo
    expect(matchesType(strToU8("text"), "application/x-msdownload")).toBe(false);
  });
});

describe("PDF", () => {
  it("reads text with page numbers and headings, and finds pages without text", async () => {
    const pdf = await PDFDocument.create();
    const font = await pdf.embedFont(StandardFonts.Helvetica);
    const first = pdf.addPage([400, 600]);
    first.drawText("Quadratische Gleichungen", { x: 40, y: 540, size: 22, font });
    first.drawText("Eine quadratische Gleichung hat höchstens zwei Lösungen.", { x: 40, y: 500, size: 11, font });
    first.drawText("Man bringt sie zuerst auf Normalform.", { x: 40, y: 486, size: 11, font });
    pdf.addPage([400, 600]).drawLine({ start: { x: 10, y: 10 }, end: { x: 300, y: 400 } }); // tablet handwriting

    const { pages, needsVision } = await readPdf(await pdf.save());
    expect(pages[0]).toBe(
      "# Quadratische Gleichungen\n\nEine quadratische Gleichung hat höchstens zwei Lösungen.\nMan bringt sie zuerst auf Normalform.",
    );
    expect(needsVision).toEqual([2]);
  });

  it("reports broken files", async () => {
    await expect(readPdf(strToU8("%PDF-1.7 not really"))).rejects.toMatchObject({ code: "corrupt" });
  });
});

describe("Word", () => {
  it("keeps headings, lists and formulas", async () => {
    const { pages } = await parseDocx(
      docx(`
        <w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Lösungsformel</w:t></w:r></w:p>
        <w:p><w:r><w:t xml:space="preserve">Es gilt </w:t></w:r><m:oMath><m:r><m:t>x=</m:t></m:r><m:f><m:num><m:r><m:t>-p</m:t></m:r></m:num><m:den><m:r><m:t>2</m:t></m:r></m:den></m:f><m:r><m:t>±</m:t></m:r><m:rad><m:deg/><m:e><m:sSup><m:e><m:r><m:t>p</m:t></m:r></m:e><m:sup><m:r><m:t>2</m:t></m:r></m:sup></m:sSup></m:e></m:rad></m:oMath><w:r><w:t> &amp; mehr.</w:t></w:r></w:p>
      `),
    );
    const text = tidyText(pages[0].text);
    expect(text).toContain("x=(-p)/2±√(p^2)");
    expect(text).toContain("& mehr.");
    expect(text).toContain("Lösungsformel");
  });

  it("rejects other zip files", async () => {
    await expect(parseDocx(zipSync({ "a.txt": strToU8("hi") }))).rejects.toMatchObject({ code: "wrong_type" });
  });
});

describe("PowerPoint", () => {
  const slide = (title: string, body: string) =>
    strToU8(
      `<p:sld xmlns:p="p" xmlns:a="a" xmlns:r="r"><p:cSld><p:spTree><p:sp><p:nvSpPr><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr><p:txBody><a:p><a:r><a:t>${title}</a:t></a:r></a:p></p:txBody></p:sp><p:sp><p:txBody><a:p><a:r><a:t>${body}</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld></p:sld>`,
    );

  it("numbers slides the way they are shown, not the way they were created", () => {
    const { pages, pageCount } = parsePptx(
      zipSync({
        "ppt/presentation.xml": strToU8('<p:presentation xmlns:p="p" xmlns:r="r"><p:sldIdLst><p:sldId id="1" r:id="rId9"/><p:sldId id="2" r:id="rId8"/></p:sldIdLst></p:presentation>'),
        "ppt/_rels/presentation.xml.rels": strToU8('<Relationships><Relationship Id="rId8" Target="slides/slide1.xml"/><Relationship Id="rId9" Target="slides/slide2.xml"/></Relationships>'),
        "ppt/slides/slide1.xml": slide("Zweite Folie", "Lichtreaktion &amp; Calvin-Zyklus"),
        "ppt/slides/slide2.xml": slide("Erste Folie", "Photosynthese"),
      }),
    );
    expect(pageCount).toBe(2);
    expect(pages).toEqual([
      { page: 1, text: "# Erste Folie\n\nPhotosynthese" },
      { page: 2, text: "# Zweite Folie\n\nLichtreaktion & Calvin-Zyklus" },
    ]);
  });
});

describe("cleaning", () => {
  it("joins hyphenated German words", () => {
    expect(tidyText("Der Zusam-\nmenhang ist li-\nnear.")).toBe("Der Zusammenhang ist linear.");
  });

  it("removes running headers and page numbers, but not content", () => {
    const pages = Array.from({ length: 6 }, (_, i) => ({
      page: i + 1,
      text: `Skriptum Physik 4CHIF\nKapitel ${"abcdef"[i]}: eigener Inhalt\nSatz über ${"abcdef"[i]}.\nSeite ${i + 1} von 6`,
    }));
    const cleaned = cleanPages(pages);
    expect(cleaned[2].text).toBe("Kapitel c: eigener Inhalt\nSatz über c.");
  });
});

describe("chunking", () => {
  const paragraph = (n: number) => `Absatz ${n}. ${"Die Normalform einer quadratischen Gleichung braucht man für die Lösungsformel. ".repeat(6)}`.trim();
  const long = [
    { page: 1, text: `# Kapitel 1\n\n${Array.from({ length: 10 }, (_, i) => paragraph(i)).join("\n\n")}` },
    { page: 2, text: Array.from({ length: 10 }, (_, i) => paragraph(i + 10)).join("\n\n") },
    { page: 3, text: `# Kapitel 2\n\n${paragraph(20)}` },
  ];

  it("stays within the size limits and knows pages and headings", () => {
    const chunks = chunkPages(long);
    for (const chunk of chunks) expect(chunk.tokens).toBeLessThanOrEqual(CHUNK_MAX);
    expect(chunks.length).toBeGreaterThan(4);
    expect(chunks[0]).toMatchObject({ heading: "Kapitel 1", pageStart: 1 });
    expect(chunks.at(-1)).toMatchObject({ heading: "Kapitel 2", pageEnd: 3 });
  });

  it("loses nothing", () => {
    const all = chunkPages(long).map((chunk) => chunk.content).join("\n");
    for (let i = 0; i <= 20; i += 1) expect(all).toContain(`Absatz ${i}.`);
  });

  it("overlaps neighbouring chunks of the same section", () => {
    const [first, second] = chunkPages(long);
    const overlap = second.content.split("\n\n")[0];
    expect(first.content.endsWith(overlap)).toBe(true);
    expect(estimateTokens(overlap)).toBeGreaterThan(20);
  });

  it("cuts monster paragraphs", () => {
    const chunks = chunkPages([{ page: 1, text: "wort ".repeat(6000) }]);
    for (const chunk of chunks) expect(chunk.tokens).toBeLessThanOrEqual(CHUNK_MAX);
    expect(chunks.map((c) => c.content).join(" ").match(/wort/g)?.length).toBeGreaterThanOrEqual(6000);
  });

  it("makes one chunk of a short note", () => {
    expect(chunkPages([{ page: null, text: "Kurze Notiz über Ableitungen." }])).toHaveLength(1);
    expect(chunkPages([])).toEqual([]);
  });
});

describe("reading what the vision model wrote", () => {
  it("assigns pages", () => {
    expect([...splitPages("=== PAGE 4 ===\nvier\n\n=== PAGE 5 ===\nfünf\nzwei Zeilen", [4, 5])]).toEqual([
      [4, "vier"],
      [5, "fünf\nzwei Zeilen"],
    ]);
  });
  it("copes with a model that restarts at 1 or forgets the markers", () => {
    expect([...splitPages("=== PAGE 1 ===\na\n=== PAGE 2 ===\nb", [7, 8])]).toEqual([[7, "a"], [8, "b"]]);
    expect([...splitPages("nur Text", [3])]).toEqual([[3, "nur Text"]]);
  });
});
