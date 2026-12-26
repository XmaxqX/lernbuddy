import "server-only";

import sharp from "sharp";

import { sniffKind } from "./sniff";
import { DocumentError } from "./types";

/** What vision models get to see: enough for handwriting, and small enough for every provider. */
export const FOR_MODELS = { longEdge: 1600, quality: 80 };
/** Text recognition without a model needs more detail. */
export const FOR_PRINT = { longEdge: 2200, quality: 90 };

/**
 * Any phone photo as an upright JPEG of sensible size: HEIC becomes readable
 * for browsers and models, and a 12 MP photo doesn't cost 12 MP worth of tokens.
 */
export async function normalizeImage(bytes: Uint8Array, { longEdge, quality } = FOR_MODELS): Promise<Uint8Array> {
  try {
    let input: Uint8Array = bytes;
    if (sniffKind(bytes) === "heic") {
      const { default: convert } = await import("heic-convert");
      input = new Uint8Array(await convert({ buffer: Buffer.from(bytes), format: "JPEG", quality: 0.92 }));
    }
    const output = await sharp(input)
      .rotate()
      .resize({ width: longEdge, height: longEdge, fit: "inside", withoutEnlargement: true })
      .flatten({ background: "#ffffff" })
      .jpeg({ quality })
      .toBuffer();
    return new Uint8Array(output);
  } catch (cause) {
    throw new DocumentError("corrupt", { cause });
  }
}
