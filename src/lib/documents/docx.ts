import { strToU8, unzipSync, zipSync } from "fflate";
import mammoth from "mammoth";

import { DocumentError, type ParsedDocument } from "./types";
import { decodeEntities, descendants, formulaToText, parseXml } from "./xml";
import { readZip } from "./zip";

/** Word files have no fixed pages, so sources are named by heading instead. */
export async function parseDocx(bytes: Uint8Array): Promise<ParsedDocument> {
  const names = readZip(bytes, (name) => name === "word/document.xml");
  const xml = names.get("word/document.xml");
  if (!xml) throw new DocumentError("wrong_type");

  let html: string;
  try {
    const { value } = await mammoth.convertToHtml(
      { buffer: Buffer.from(withReadableFormulas(bytes, xml)) },
      { convertImage: mammoth.images.imgElement(async () => ({ src: "" })) },
    );
    html = value;
  } catch (cause) {
    throw new DocumentError("corrupt", { cause });
  }
  return { pages: [{ page: null, text: htmlToText(html) }], pageCount: null, truncated: false };
}

/** Mammoth skips formulas. Swap them for plain text runs first. */
function withReadableFormulas(bytes: Uint8Array, xml: string): Uint8Array {
  if (!xml.includes("<m:oMath")) return bytes;
  const replaced = xml.replace(/<m:oMath(?:\s[^>]*)?>[\s\S]*?<\/m:oMath>/g, (formula) => {
    const node = [...descendants(parseXml(formula), "m:oMath")][0];
    const text = node ? formulaToText(node) : "";
    const escaped = text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    return `<w:r><w:t xml:space="preserve"> ${escaped} </w:t></w:r>`;
  });
  const unwrapped = replaced.replace(/<\/?m:oMathPara(?:\s[^>]*)?>/g, "").replace(/<m:oMathParaPr>[\s\S]*?<\/m:oMathParaPr>/g, "");
  const files = unzipSync(bytes);
  files["word/document.xml"] = strToU8(unwrapped);
  return zipSync(files, { level: 0 });
}

/** Turns mammoth's simple HTML into text with "# " headings, lists and table rows. */
export function htmlToText(html: string): string {
  return decodeEntities(
    html
      .replace(/<h[1-6][^>]*>([\s\S]*?)<\/h[1-6]>/g, (_, title: string) => `\n\n# ${title.replace(/<[^>]+>/g, " ").trim()}\n\n`)
      .replace(/<li[^>]*>/g, "\n- ")
      .replace(/<\/t[dh]>\s*<t[dh][^>]*>/g, " | ")
      .replace(/<\/tr>/g, "\n")
      .replace(/<sup>([\s\S]*?)<\/sup>/g, "^$1")
      .replace(/<sub>([\s\S]*?)<\/sub>/g, "_$1")
      .replace(/<br\s*\/?>/g, "\n")
      .replace(/<\/(?:p|ul|ol|table)>/g, "\n\n")
      .replace(/<[^>]+>/g, ""),
  );
}
