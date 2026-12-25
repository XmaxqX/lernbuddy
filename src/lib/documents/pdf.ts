import type { StructuredTextItem } from "unpdf";

import { DocumentError, MAX_PAGES } from "./types";

export interface PdfText {
  /** One entry per page, empty for pages that have to be read by a vision model. */
  pages: string[];
  /** Page numbers (from 1) without usable text: scans, photos, tablet handwriting. */
  needsVision: number[];
}

const MIN_TEXT = 40;
const MIN_HIDDEN_TEXT = 200;

export async function readPdf(bytes: Uint8Array): Promise<PdfText> {
  const { extractTextItems, getDocumentProxy, inspectPages } = await import("unpdf");
  try {
    // PDF.js takes over the buffer it is given, so it gets its own copy.
    const document = await getDocumentProxy(bytes.slice());
    try {
      if (document.numPages > MAX_PAGES) throw new DocumentError("too_long");
      const { items } = await extractTextItems(document);
      const { pages: inspected } = await inspectPages(document);
      const bodySize = bodyFontSize(items);

      const pages: string[] = [];
      const needsVision: number[] = [];
      inspected.forEach((page, index) => {
        const visible = page.textLength - page.invisibleTextLength;
        // Scanners add an invisible text layer; that is good enough for print.
        const usable = visible >= MIN_TEXT || page.invisibleTextLength >= MIN_HIDDEN_TEXT;
        pages.push(usable ? pageText(items[index] ?? [], bodySize) : "");
        if (!usable) needsVision.push(index + 1);
      });
      return { pages, needsVision };
    } finally {
      await document.loadingTask.destroy();
    }
  } catch (cause) {
    if (cause instanceof DocumentError) throw cause;
    if (cause instanceof Error && cause.name === "PasswordException") throw new DocumentError("password", { cause });
    throw new DocumentError("corrupt", { cause });
  }
}

/** The size most characters are set in. */
function bodyFontSize(pages: StructuredTextItem[][]): number {
  const weights = new Map<number, number>();
  for (const items of pages) {
    for (const item of items) {
      const size = Math.round(item.fontSize * 2) / 2;
      weights.set(size, (weights.get(size) ?? 0) + item.str.trim().length);
    }
  }
  return [...weights.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0;
}

interface Line {
  text: string;
  size: number;
  y: number;
  endX: number;
}

/** Puts the text snippets of a page back into lines, paragraphs and headings. */
export function pageText(items: StructuredTextItem[], bodySize: number): string {
  const lines: Line[] = [];
  let current: Line | null = null;
  for (const item of items) {
    if (item.str === "" && !item.hasEOL) continue;
    const sameLine: boolean = current !== null && Math.abs(current.y - item.y) < Math.max(current.size, item.fontSize) * 0.6;
    if (current && sameLine) {
      const gap: number = item.x - current.endX;
      const needsSpace: boolean = gap > item.fontSize * 0.18 && !/\s$/.test(current.text) && !/^\s/.test(item.str);
      current.text += needsSpace ? ` ${item.str}` : item.str;
      current.endX = Math.max(current.endX, item.x + item.width);
      current.size = Math.max(current.size, item.str.trim() ? item.fontSize : 0);
    } else if (item.str.trim()) {
      current = { text: item.str, size: item.fontSize, y: item.y, endX: item.x + item.width };
      lines.push(current);
    }
  }

  let result = "";
  let previous: Line | null = null;
  let previousHeading = false;
  for (const line of lines) {
    const text = line.text.replace(/\s+/g, " ").trim();
    if (!text) continue;
    const heading = bodySize > 0 && line.size >= bodySize * 1.2 && text.length <= 120 && /\p{L}{2}/u.test(text);
    const gap = previous ? previous.y - line.y : 0;
    if (heading && previousHeading && previous && gap < line.size * 2) result += ` ${text}`;
    else if (heading) result += `\n\n# ${text}`;
    else if (previousHeading || gap > Math.max(line.size, bodySize) * 1.8 || gap < 0) result += `\n\n${text}`;
    else result += `\n${text}`;
    previous = line;
    previousHeading = heading;
  }
  return result.trim();
}
