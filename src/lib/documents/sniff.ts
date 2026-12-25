import type { FileMime } from "./types";

const ascii = (bytes: Uint8Array, start: number, end: number) => String.fromCharCode(...bytes.subarray(start, end));

const HEIC_BRANDS = new Set(["heic", "heix", "hevc", "hevx", "heim", "heis", "mif1", "msf1"]);

/** What the bytes really are, whatever the file is called. */
export function sniffKind(bytes: Uint8Array): "pdf" | "zip" | "jpeg" | "png" | "webp" | "heic" | "text" | "unknown" {
  if (bytes.length === 0) return "unknown";
  // Some generators put a few bytes in front of the PDF header.
  if (ascii(bytes, 0, Math.min(1024, bytes.length)).includes("%PDF-")) return "pdf";
  if (bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04) return "zip";
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "jpeg";
  if (bytes[0] === 0x89 && ascii(bytes, 1, 4) === "PNG") return "png";
  if (ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 12) === "WEBP") return "webp";
  if (ascii(bytes, 4, 8) === "ftyp" && HEIC_BRANDS.has(ascii(bytes, 8, 12))) return "heic";
  return looksLikeText(bytes) ? "text" : "unknown";
}

function looksLikeText(bytes: Uint8Array): boolean {
  const sample = bytes.subarray(0, 64 * 1024);
  if (sample.includes(0)) return false;
  let control = 0;
  for (const byte of sample) if (byte < 9 || (byte > 13 && byte < 32)) control += 1;
  return control / sample.length < 0.01;
}

const EXPECTED: Record<FileMime, ReturnType<typeof sniffKind>[]> = {
  "application/pdf": ["pdf"],
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": ["zip"],
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": ["zip"],
  "text/plain": ["text"],
  "text/markdown": ["text"],
  // Phones like to rename photos, so any image we can read counts as an image.
  "image/jpeg": ["jpeg", "png", "webp", "heic"],
  "image/png": ["jpeg", "png", "webp", "heic"],
  "image/webp": ["jpeg", "png", "webp", "heic"],
  "image/heic": ["jpeg", "png", "webp", "heic"],
  "image/heif": ["jpeg", "png", "webp", "heic"],
};

export function matchesType(bytes: Uint8Array, mime: string): boolean {
  return EXPECTED[mime as FileMime]?.includes(sniffKind(bytes)) ?? false;
}
