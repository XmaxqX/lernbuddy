import { bodyFontSize, pageText } from "./layout";
import { DocumentError, MAX_PAGES, MIN_PAGE_TEXT } from "./types";

export interface PdfText {
  /** One entry per page, empty for pages that are only a picture. */
  pages: string[];
  /** Page numbers (from 1) without usable text: scans, photos, tablet handwriting. */
  scans: number[];
}

/** Enough for a title page. With a large picture on the page it takes more, because the content may be in there. */
const MIN_TEXT = 40;
const LARGE_PICTURE = 0.3;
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
      const scans: number[] = [];
      inspected.forEach((page, index) => {
        const visible = page.textLength - page.invisibleTextLength;
        // Scanners add an invisible text layer; that is good enough for print.
        const needed = page.imageCoverage > LARGE_PICTURE ? MIN_PAGE_TEXT : MIN_TEXT;
        const usable = visible > needed || page.invisibleTextLength >= MIN_HIDDEN_TEXT;
        pages.push(usable ? pageText(items[index] ?? [], bodySize) : "");
        if (!usable) scans.push(index + 1);
      });
      return { pages, scans };
    } finally {
      await document.loadingTask.destroy();
    }
  } catch (cause) {
    if (cause instanceof DocumentError) throw cause;
    if (cause instanceof Error && cause.name === "PasswordException") throw new DocumentError("password", { cause });
    throw new DocumentError("corrupt", { cause });
  }
}
