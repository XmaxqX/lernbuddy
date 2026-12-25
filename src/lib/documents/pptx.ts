import { DocumentError, MAX_PAGES, type ParsedDocument } from "./types";
import { child, descendants, formulaToText, parseXml, type XmlNode } from "./xml";
import { readZip } from "./zip";

export function parsePptx(bytes: Uint8Array): ParsedDocument {
  const files = readZip(bytes, (name) =>
    /^ppt\/(?:presentation\.xml|_rels\/presentation\.xml\.rels|slides\/slide\d+\.xml|slides\/_rels\/slide\d+\.xml\.rels|notesSlides\/notesSlide\d+\.xml)$/.test(
      name,
    ),
  );
  if (!files.has("ppt/presentation.xml")) throw new DocumentError("wrong_type");

  const order = slideOrder(files);
  if (order.length > MAX_PAGES) throw new DocumentError("too_long");
  return {
    pages: order.map((path, index) => ({ page: index + 1, text: slideText(files, path) })),
    pageCount: order.length,
    truncated: false,
  };
}

/** File names keep the order slides were created in; the presentation knows the real one. */
function slideOrder(files: Map<string, string>): string[] {
  const targets = relations(files.get("ppt/_rels/presentation.xml.rels"));
  const presentation = parseXml(files.get("ppt/presentation.xml") ?? "");
  const ordered = [...descendants(presentation, "p:sldId")]
    .map((slide) => targets.get(slide.attributes["r:id"]))
    .map((target) => target?.replace(/^\/?(?:ppt\/)?/, "ppt/"))
    .filter((path): path is string => path !== undefined && files.has(path));
  if (ordered.length > 0) return ordered;
  return [...files.keys()]
    .filter((name) => /^ppt\/slides\/slide\d+\.xml$/.test(name))
    .sort((a, b) => Number(/\d+/.exec(a)?.[0]) - Number(/\d+/.exec(b)?.[0]));
}

function relations(xml: string | undefined): Map<string, string> {
  if (!xml) return new Map();
  return new Map([...descendants(parseXml(xml), "Relationship")].map((node) => [node.attributes.Id, node.attributes.Target]));
}

function slideText(files: Map<string, string>, path: string): string {
  const slide = parseXml(files.get(path) ?? "");
  const blocks: string[] = [];
  for (const shape of descendants(slide)) {
    if (shape.name === "p:sp") {
      const placeholder = [...descendants(shape, "p:ph")][0]?.attributes.type;
      const text = paragraphs(shape);
      if (!text) continue;
      if (placeholder === "title" || placeholder === "ctrTitle") blocks.unshift(`# ${text.replace(/\n+/g, " ")}`);
      else if (!["sldNum", "ftr", "dt"].includes(placeholder ?? "")) blocks.push(text);
    } else if (shape.name === "a:tbl") {
      blocks.push(
        [...descendants(shape, "a:tr")]
          .map((row) => row.children.filter((cell) => cell.name === "a:tc").map((cell) => paragraphs(cell).replace(/\n/g, " ")).join(" | "))
          .join("\n"),
      );
    }
  }

  const slideRelations = relations(files.get(path.replace("slides/", "slides/_rels/").concat(".rels")));
  const notesPath = [...slideRelations.values()].find((target) => target.includes("notesSlide"));
  const notes = notesPath ? files.get(`ppt/notesSlides/${notesPath.split("/").pop()}`) : undefined;
  if (notes) {
    const body = [...descendants(parseXml(notes), "p:sp")].find(
      (shape) => [...descendants(shape, "p:ph")][0]?.attributes.type === "body",
    );
    const text = body ? paragraphs(body) : "";
    if (text) blocks.push(`Notizen: ${text}`);
  }
  return blocks.join("\n\n");
}

function paragraphs(container: XmlNode): string {
  return [...descendants(container, "a:p")]
    .map((paragraph) => runs(paragraph).replace(/[ \t]+/g, " ").trim())
    .filter(Boolean)
    .join("\n");
}

function runs(node: XmlNode): string {
  return node.children
    .map((part) => {
      if (part.name === "a:r" || part.name === "a:fld") return child(part, "a:t")?.text ?? "";
      if (part.name === "a:br") return "\n";
      if (part.name === "m:oMath" || part.name === "m:oMathPara") return ` ${formulaToText(part)} `;
      // PowerPoint wraps formulas in a choice with a picture as fallback.
      if (part.name === "mc:AlternateContent") return runs(child(part, "mc:Choice") ?? part);
      if (part.name === "a14:m") return runs(part);
      return "";
    })
    .join("");
}
