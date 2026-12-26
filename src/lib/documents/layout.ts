/** A snippet of text on a PDF page. PDF.js delivers these, in the browser and on the server. */
export interface TextItem {
  str: string;
  x: number;
  y: number;
  width: number;
  fontSize: number;
  hasEOL: boolean;
}

/** The size most characters are set in. */
export function bodyFontSize(pages: TextItem[][]): number {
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
export function pageText(items: TextItem[], bodySize: number): string {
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
