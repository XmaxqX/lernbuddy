import "server-only";

import sharp from "sharp";

import { sniffKind } from "./sniff";
import { DocumentError } from "./types";

const LONG_EDGE = 2048;

/**
 * Any phone photo as an upright JPEG of sensible size: HEIC becomes readable
 * for browsers and models, and a 12 MP photo doesn't cost 12 MP worth of tokens.
 */
export async function normalizeImage(bytes: Uint8Array): Promise<Uint8Array> {
  try {
    let input: Uint8Array = bytes;
    if (sniffKind(bytes) === "heic") {
      const { default: convert } = await import("heic-convert");
      input = new Uint8Array(await convert({ buffer: Buffer.from(bytes), format: "JPEG", quality: 0.92 }));
    }
    const output = await sharp(input)
      .rotate()
      .resize({ width: LONG_EDGE, height: LONG_EDGE, fit: "inside", withoutEnlargement: true })
      .flatten({ background: "#ffffff" })
      .jpeg({ quality: 84 })
      .toBuffer();
    return new Uint8Array(output);
  } catch (cause) {
    throw new DocumentError("corrupt", { cause });
  }
}
