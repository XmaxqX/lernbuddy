import "server-only";

import { cleanPages } from "./clean";
import { parseDocx } from "./docx";
import { normalizeImage } from "./image";
import { readPdf } from "./pdf";
import { parsePptx } from "./pptx";
import { matchesType } from "./sniff";
import { DocumentError, FILE_TYPES, isImageMime, MAX_VISION_PAGES, type ParsedDocument } from "./types";
import { transcribeImage, transcribePdfPages } from "./vision";

interface Input {
  bytes: Uint8Array;
  mime: string;
  userId: string;
  documentId: string;
}

/** Any supported file as clean text with page numbers. */
export async function parseDocument({ bytes, mime, userId, documentId }: Input): Promise<ParsedDocument> {
  if (!matchesType(bytes, mime)) throw new DocumentError("wrong_type");
  const parsed = await read(bytes, mime, { userId, documentId });
  const pages = cleanPages(parsed.pages);
  if (pages.reduce((sum, page) => sum + page.text.length, 0) < 20) throw new DocumentError("no_text");
  return { ...parsed, pages };
}

async function read(bytes: Uint8Array, mime: string, context: { userId: string; documentId: string }): Promise<ParsedDocument> {
  if (isImageMime(mime)) {
    const text = await transcribeImage(await normalizeImage(bytes), context);
    return { pages: [{ page: null, text }], pageCount: null, truncated: false };
  }
  switch (mime) {
    case FILE_TYPES.pdf:
      return parsePdf(bytes, context);
    case FILE_TYPES.docx:
      return parseDocx(bytes);
    case FILE_TYPES.pptx:
      return parsePptx(bytes);
    default:
      return { pages: [{ page: null, text: new TextDecoder("utf-8").decode(bytes) }], pageCount: null, truncated: false };
  }
}

async function parsePdf(bytes: Uint8Array, context: { userId: string; documentId: string }): Promise<ParsedDocument> {
  const { pages, needsVision } = await readPdf(bytes);
  const readable = needsVision.slice(0, MAX_VISION_PAGES);
  const seen = readable.length > 0 ? await transcribePdfPages(bytes, readable, context) : new Map<number, string>();
  return {
    pages: pages.map((text, index) => ({ page: index + 1, text: seen.get(index + 1) ?? text })),
    pageCount: pages.length,
    truncated: needsVision.length > readable.length,
  };
}
