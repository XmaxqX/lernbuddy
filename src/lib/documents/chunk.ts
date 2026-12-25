import type { ParsedPage } from "./types";

export interface Chunk {
  content: string;
  heading: string | null;
  pageStart: number | null;
  pageEnd: number | null;
  tokens: number;
}

export const CHUNK_TARGET = 600;
export const CHUNK_MAX = 800;
export const CHUNK_OVERLAP = 90;

/** German and English prose lands around 3.6 characters per token. Close enough to size chunks. */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 3.6);
}

interface Block {
  text: string;
  page: number | null;
  heading: string | null;
  /** First block under a new heading: a good place to cut. */
  startsSection: boolean;
}

/** Cuts text into overlapping pieces of 500 to 800 tokens that know their pages and heading. */
export function chunkPages(pages: ParsedPage[]): Chunk[] {
  const chunks: Chunk[] = [];
  let open: Block[] = [];
  let size = 0;

  const flush = (carryOver: boolean) => {
    if (open.length === 0) return;
    const chunk = toChunk(open);
    chunks.push(chunk);
    const tail = carryOver ? lastSentences(chunk.content) : "";
    const last = open[open.length - 1];
    open = tail ? [{ text: tail, page: last.page, heading: last.heading, startsSection: false }] : [];
    size = estimateTokens(tail);
  };

  for (const block of blocks(pages)) {
    const tokens = estimateTokens(block.text);
    if (block.startsSection && size >= CHUNK_TARGET / 2) flush(false);
    else if (size > 0 && size + tokens > CHUNK_MAX) flush(true);
    open.push(block);
    size += tokens;
    if (size >= CHUNK_TARGET) flush(true);
  }

  // What is left may be nothing but the overlap of the last chunk.
  const rest = open.map((block) => block.text).join("\n\n");
  if (rest && !chunks.at(-1)?.content.endsWith(rest)) flush(false);
  return chunks;
}

function toChunk(blocks: Block[]): Chunk {
  const content = blocks.map((block) => block.text).join("\n\n").trim();
  const numbers = blocks.map((block) => block.page).filter((page): page is number => page !== null);
  return {
    content,
    heading: blocks.find((block) => block.heading)?.heading ?? null,
    pageStart: numbers.length ? Math.min(...numbers) : null,
    pageEnd: numbers.length ? Math.max(...numbers) : null,
    tokens: estimateTokens(content),
  };
}

function* blocks(pages: ParsedPage[]): Generator<Block> {
  let heading: string | null = null;
  for (const page of pages) {
    for (const paragraph of page.text.split(/\n{2,}/)) {
      const text = paragraph.trim();
      if (!text) continue;
      const title = /^#+ +(.+)$/m.exec(text.split("\n")[0]);
      if (title) heading = title[1].trim().slice(0, 200);
      const plain = text.replace(/^#+ +/, "");
      const parts = splitLong(plain);
      for (let i = 0; i < parts.length; i += 1) {
        yield { text: parts[i], page: page.page, heading, startsSection: Boolean(title) && i === 0 };
      }
    }
  }
}

/** A paragraph longer than a chunk is cut at line or sentence ends, in the worst case anywhere. */
function splitLong(text: string): string[] {
  if (estimateTokens(text) <= CHUNK_TARGET) return [text];
  const limit = Math.floor(CHUNK_TARGET * 3.6);
  const parts: string[] = [];
  let part = "";
  for (const sentence of text.split(/(?<=[.!?:;])\s+|\n/)) {
    for (const piece of sentence.length > limit ? (sentence.match(new RegExp(`[\\s\\S]{1,${limit}}`, "g")) ?? []) : [sentence]) {
      if (part && part.length + piece.length + 1 > limit) {
        parts.push(part);
        part = "";
      }
      part = part ? `${part} ${piece}` : piece;
    }
  }
  if (part) parts.push(part);
  return parts;
}

/** The end of a chunk, repeated at the start of the next so no thought is cut in half. */
function lastSentences(text: string): string {
  const limit = Math.floor(CHUNK_OVERLAP * 3.6);
  if (text.length <= limit) return "";
  const tail = text.slice(-limit);
  const start = /(?<=[.!?:;])\s+|\n/.exec(tail);
  const cut = start ? tail.slice(start.index + start[0].length) : tail.slice(tail.indexOf(" ") + 1);
  return cut.trim();
}
