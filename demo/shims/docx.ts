import { DocumentError, type ParsedDocument } from "@/lib/documents/types";
import { decodeEntities } from "@/lib/documents/xml";
import { readZip } from "@/lib/documents/zip";

/** Paragraph by paragraph, without the tables and headings the server can read. */
export async function parseDocx(bytes: Uint8Array): Promise<ParsedDocument> {
  const xml = readZip(bytes, (name) => name === "word/document.xml").get("word/document.xml");
  if (!xml) throw new DocumentError("wrong_type");
  const paragraphs = xml.split("</w:p>").map((part) => [...part.matchAll(/<w:t[^>]*>([^<]*)<\/w:t>/g)].map((match) => match[1]).join(""));
  return { pages: [{ page: null, text: decodeEntities(paragraphs.join("\n\n")) }], pageCount: null, truncated: false };
}
