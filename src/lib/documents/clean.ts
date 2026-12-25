import type { ParsedPage } from "./types";

/** Tidies extracted text and drops headers and footers that repeat on every page. */
export function cleanPages(pages: ParsedPage[]): ParsedPage[] {
  const tidy = pages.map((page) => ({ ...page, text: tidyText(page.text) }));
  const repeated = repeatedLines(tidy.map((page) => page.text));
  return tidy
    .map((page) => ({
      ...page,
      text: page.text
        .split("\n")
        .filter((line, index, lines) => !(isEdge(index, lines.length) && repeated.has(fingerprint(line))))
        .join("\n")
        .replace(/\n{3,}/g, "\n\n")
        .trim(),
    }))
    .filter((page) => page.text.length > 0);
}

export function tidyText(text: string): string {
  return text
    .normalize("NFC")
    .replace(/\r\n?/g, "\n")
    .replace(/\u00ad/g, "") // soft hyphens
    .replace(/[\u00a0\u2000-\u200a\u202f]/g, " ")
    .replace(/[\u200b-\u200d\ufeff]/g, "")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "")
    .replace(/(\p{Ll})-\n(\p{Ll})/gu, "$1$2") // Zusam-\nmenhang
    .replace(/[ \t]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

const EDGE_LINES = 2;
const isEdge = (index: number, count: number) => index < EDGE_LINES || index >= count - EDGE_LINES;
/** "Seite 3 von 12" and "Seite 4 von 12" are the same footer. */
const fingerprint = (line: string) => line.trim().toLowerCase().replace(/\d+/g, "#");

function repeatedLines(texts: string[]): Set<string> {
  if (texts.length < 4) return new Set();
  const counts = new Map<string, number>();
  for (const text of texts) {
    const lines = text.split("\n");
    const edges = new Set(lines.filter((_, index) => isEdge(index, lines.length)).map(fingerprint));
    for (const line of edges) if (line && line.length <= 120) counts.set(line, (counts.get(line) ?? 0) + 1);
  }
  return new Set([...counts].filter(([, count]) => count >= texts.length * 0.6).map(([line]) => line));
}
