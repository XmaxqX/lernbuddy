"use client";

import { bodyFontSize, pageText, type TextItem } from "./layout";
import { MAX_PAGES, MIN_PAGE_TEXT, type ReadPages } from "./types";

export interface PdfTextLayer {
  pageCount: number;
  /** Only pages with enough text. The rest are pictures of pages, which the server reads. */
  pages: ReadPages;
}

/** The request that registers a document has to stay well below what hosts accept. */
const MAX_CHARACTERS = 1_500_000;

/**
 * Takes the text out of a digital PDF right in the browser, before the upload:
 * at once, for free and without a model. Null if that isn't possible (password,
 * damaged, huge); then the server has a look.
 */
export async function readTextLayer(file: File): Promise<PdfTextLayer | null> {
  try {
    const pdfjs = await import("pdfjs-dist");
    pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
    const loading = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
    try {
      const document = await loading.promise;
      if (document.numPages > MAX_PAGES) return null;
      const items: TextItem[][] = [];
      let characters = 0;
      for (let number = 1; number <= document.numPages; number += 1) {
        const page = await document.getPage(number);
        const found = (await page.getTextContent()).items.flatMap((item) =>
          "str" in item
            ? [
                {
                  str: item.str,
                  x: item.transform[4],
                  y: item.transform[5],
                  width: item.width,
                  fontSize: Math.hypot(item.transform[2], item.transform[3]) || item.height,
                  hasEOL: item.hasEOL,
                },
              ]
            : [],
        );
        page.cleanup();
        items.push(found);
        characters += found.reduce((sum, { str }) => sum + str.length, 0);
        if (characters > MAX_CHARACTERS) return null;
      }
      const bodySize = bodyFontSize(items);
      const pages: ReadPages = {};
      items.forEach((page, index) => {
        const text = pageText(page, bodySize);
        if (text.replace(/\s/g, "").length > MIN_PAGE_TEXT) pages[index + 1] = text;
      });
      return { pageCount: document.numPages, pages };
    } finally {
      await loading.destroy();
    }
  } catch {
    return null;
  }
}
