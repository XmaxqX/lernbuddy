export interface Citation {
  n: number;
  documentId: string;
  documentName: string;
  pageStart: number | null;
  pageEnd: number | null;
  heading: string | null;
}

export interface Excerpt extends Citation {
  content: string;
}

export function pageLabel(citation: Pick<Citation, "pageStart" | "pageEnd">, abbreviation = "p."): string | null {
  if (citation.pageStart === null) return null;
  const range =
    citation.pageEnd !== null && citation.pageEnd !== citation.pageStart
      ? `${citation.pageStart}–${citation.pageEnd}`
      : String(citation.pageStart);
  return `${abbreviation} ${range}`;
}

/** What the model sees. The numbers are what it cites. */
export function formatExcerpts(excerpts: Excerpt[]): string {
  return excerpts
    .map((excerpt) => {
      const source = [`"${excerpt.documentName}"`, pageLabel(excerpt), excerpt.heading].filter(Boolean).join(", ");
      return `[${excerpt.n}] ${source}\n<excerpt>\n${excerpt.content}\n</excerpt>`;
    })
    .join("\n\n");
}

const MARKER = /\[(\d{1,2}(?:\s*,\s*\d{1,2})*)\](?!\()/g;

/** The sources an answer really mentions. Numbers that don't exist are ignored. */
export function usedCitations(text: string, available: Citation[]): Citation[] {
  const numbers = new Set([...text.matchAll(MARKER)].flatMap((match) => match[1].split(",").map(Number)));
  return available
    .filter((citation) => numbers.has(citation.n))
    .map(({ n, documentId, documentName, pageStart, pageEnd, heading }) => ({ n, documentId, documentName, pageStart, pageEnd, heading }));
}

/** Makes markers clickable: [2] becomes a link to #source-2, unknown ones disappear with the space before them. */
export function linkCitations(markdown: string, citations: Pick<Citation, "n">[]): string {
  const known = new Set(citations.map((citation) => citation.n));
  return markdown.replace(new RegExp(`( ?)${MARKER.source}`, "g"), (_, space: string, list: string) => {
    const links = list
      .split(",")
      .map(Number)
      .filter((n) => known.has(n))
      .map((n) => `[${n}](#source-${n})`);
    return links.length > 0 ? space + links.join(" ") : "";
  });
}
