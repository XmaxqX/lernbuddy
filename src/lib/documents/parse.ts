import "server-only";

import { log } from "../log";
import { cleanPages } from "./clean";
import { parseDocx } from "./docx";
import { FOR_PRINT, normalizeImage } from "./image";
import { withPrintReader } from "./ocr";
import { readPdf } from "./pdf";
import { parsePptx } from "./pptx";
import { withPageImages } from "./render";
import { matchesType } from "./sniff";
import { DocumentError, FILE_TYPES, isImageMime, MAX_VISION_PAGES, type ParsedDocument, type ReadPages } from "./types";
import { transcribePage } from "./vision";

interface Input {
  bytes: Uint8Array;
  mime: string;
  userId: string;
  documentId: string;
  /** Pages somebody has read already: the browser before the upload, or an earlier attempt. */
  known: ReadPages;
  /** Number of pages, if the browser has counted them. */
  pageCount: number | null;
  /** Called with everything read so far, so that the next attempt can go on from there. */
  save: (pages: ReadPages) => Promise<void>;
  /** Better a document with gaps than none. */
  lastTry: boolean;
}

/** Any supported file as clean text with page numbers. */
export async function parseDocument(input: Input): Promise<ParsedDocument> {
  if (!matchesType(input.bytes, input.mime)) throw new DocumentError("wrong_type");
  const parsed = await read(input);
  const pages = cleanPages(parsed.pages);
  if (pages.reduce((sum, page) => sum + page.text.length, 0) < 20) throw new DocumentError("no_text");
  return { ...parsed, pages };
}

async function read(input: Input): Promise<ParsedDocument> {
  const { bytes, mime } = input;
  if (isImageMime(mime)) {
    const image = await normalizeImage(bytes, FOR_PRINT);
    const text = await withPrintReader(async (readPrint) => {
      const print = await readPrint(image);
      return print.reliable ? print.text : transcribePage(image, input);
    });
    return { pages: [{ page: null, text }], pageCount: null, truncated: false };
  }
  switch (mime) {
    case FILE_TYPES.pdf:
      return parsePdf(input);
    case FILE_TYPES.docx:
      return parseDocx(bytes);
    case FILE_TYPES.pptx:
      return parsePptx(bytes);
    default:
      return { pages: [{ page: null, text: new TextDecoder("utf-8").decode(bytes) }], pageCount: null, truncated: false };
  }
}

/** Pages with text cost nothing. Pictures of pages go through free text recognition first, and only the hard ones to a model. */
async function parsePdf(input: Input): Promise<ParsedDocument> {
  const texts = new Map(Object.entries(input.known).map(([page, text]) => [Number(page), text]));
  const result = (pageCount: number, truncated: boolean): ParsedDocument => ({
    pages: Array.from({ length: pageCount }, (_, index) => ({ page: index + 1, text: texts.get(index + 1) ?? "" })),
    pageCount,
    truncated,
  });
  if (input.pageCount && texts.size >= input.pageCount) return result(input.pageCount, false);

  const { pages, scans } = await readPdf(input.bytes);
  pages.forEach((text, index) => {
    if (text && !texts.has(index + 1)) texts.set(index + 1, text);
  });
  const unread = scans.filter((page) => !texts.has(page));
  const left = Math.max(0, MAX_VISION_PAGES - (scans.length - unread.length));
  const missing = await readScans(input, unread.slice(0, left), texts);
  return result(pages.length, missing || unread.length > left);
}

const PARALLEL = 3;
/** Leaves time for the models before the host stops the request after 300 seconds. */
const PRINT_BUDGET_MS = 120_000;

/** Fills in the texts. True if some pages stayed unread. */
async function readScans(input: Input, numbers: number[], texts: Map<number, string>): Promise<boolean> {
  if (numbers.length === 0) return false;
  const began = Date.now();
  let failure: unknown;
  const done = async (page: number, text: string) => {
    texts.set(page, text);
    await input.save(Object.fromEntries(texts));
  };

  await withPageImages(input.bytes, (render) =>
    withPrintReader(async (readPrint) => {
      const running = new Set<Promise<void>>();
      for (const page of numbers) {
        const image = await render(page);
        const print = Date.now() - began < PRINT_BUDGET_MS ? await readPrint(image) : null;
        if (print?.reliable) {
          await done(page, print.text);
          continue;
        }
        // Once every provider has said no, asking for the other pages would only cost time.
        if (failure) continue;
        const work: Promise<void> = transcribePage(image, input)
          .then((text) => done(page, text))
          .catch((error: unknown) => {
            failure ??= error;
          })
          .finally(() => running.delete(work));
        running.add(work);
        if (running.size >= PARALLEL) await Promise.race(running);
      }
      await Promise.all(running);
    }),
  );

  if (failure === undefined) return false;
  if (!input.lastTry || texts.size === 0) throw failure;
  log.warn("documents.pages_left_out", { documentId: input.documentId, error: failure });
  return true;
}
