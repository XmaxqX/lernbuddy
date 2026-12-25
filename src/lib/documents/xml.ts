/** A small XML reader for Office files. They are machine-written, so no DTDs or oddities. */
export interface XmlNode {
  name: string;
  attributes: Record<string, string>;
  children: XmlNode[];
  text: string;
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

export function decodeEntities(value: string): string {
  return value.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, entity: string) => {
    if (entity[0] !== "#") return ENTITIES[entity] ?? match;
    const code = entity[1].toLowerCase() === "x" ? Number.parseInt(entity.slice(2), 16) : Number.parseInt(entity.slice(1), 10);
    return Number.isFinite(code) && code <= 0x10ffff ? String.fromCodePoint(code) : match;
  });
}

export function parseXml(source: string): XmlNode {
  const root: XmlNode = { name: "#root", attributes: {}, children: [], text: "" };
  const stack = [root];
  const token = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[([\s\S]*?)\]\]>|<(\/?)([^\s/>]+)((?:"[^"]*"|'[^']*'|[^>"'])*?)(\/?)>|([^<]+)/g;
  for (const match of source.matchAll(token)) {
    const [, cdata, closing, name, rawAttributes, selfClosing, text] = match;
    const parent = stack[stack.length - 1];
    if (cdata !== undefined) parent.text += cdata;
    else if (text !== undefined) parent.text += decodeEntities(text);
    else if (name === undefined) continue;
    else if (closing) {
      if (stack.length > 1) stack.pop();
    } else {
      const attributes: Record<string, string> = {};
      for (const [, key, double, single] of rawAttributes.matchAll(/([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
        attributes[key] = decodeEntities(double ?? single ?? "");
      }
      const node: XmlNode = { name, attributes, children: [], text: "" };
      parent.children.push(node);
      if (!selfClosing) stack.push(node);
    }
  }
  return root;
}

export function* descendants(node: XmlNode, name?: string): Generator<XmlNode> {
  for (const child of node.children) {
    if (!name || child.name === name) yield child;
    yield* descendants(child, name);
  }
}

export function child(node: XmlNode | undefined, name: string): XmlNode | undefined {
  return node?.children.find((candidate) => candidate.name === name);
}

/**
 * Office formulas as one readable line: x^(2), (a)/(b), √(x). Word and
 * PowerPoint keep them apart from the text, so they would vanish otherwise.
 */
export function formulaToText(node: XmlNode): string {
  const inner = (name: string) => {
    const part = child(node, name);
    return part ? childrenToText(part) : "";
  };
  const group = (value: string) => (value.length > 1 ? `(${value})` : value);
  switch (node.name) {
    case "m:t":
      return node.text;
    case "m:f":
      return `${group(inner("m:num"))}/${group(inner("m:den"))}`;
    case "m:sSup":
      return `${inner("m:e")}^${group(inner("m:sup"))}`;
    case "m:sSub":
      return `${inner("m:e")}_${group(inner("m:sub"))}`;
    case "m:sSubSup":
      return `${inner("m:e")}_${group(inner("m:sub"))}^${group(inner("m:sup"))}`;
    case "m:rad": {
      const degree = inner("m:deg");
      return `${degree && degree !== "2" ? `${degree}` : ""}√(${inner("m:e")})`;
    }
    case "m:nary": {
      const symbol = [...descendants(node, "m:chr")][0]?.attributes["m:val"] ?? "∫";
      const [from, to] = [inner("m:sub"), inner("m:sup")];
      return `${symbol}${from ? `_${group(from)}` : ""}${to ? `^${group(to)}` : ""} ${inner("m:e")}`;
    }
    case "m:d":
      return `(${node.children.filter((part) => part.name === "m:e").map(childrenToText).join(", ")})`;
    case "m:rPr":
    case "m:ctrlPr":
      return "";
    default:
      return childrenToText(node);
  }
}

function childrenToText(node: XmlNode): string {
  return node.children.map(formulaToText).join("");
}
