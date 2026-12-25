import { strFromU8, unzipSync } from "fflate";

import { DocumentError } from "./types";

const MAX_UNPACKED = 120 * 1024 * 1024;

/** Unpacks only the entries we read, and refuses archives that explode on unpacking. */
export function readZip(bytes: Uint8Array, wanted: (name: string) => boolean): Map<string, string> {
  let total = 0;
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes, {
      filter(file) {
        if (!wanted(file.name)) return false;
        total += file.originalSize;
        if (total > MAX_UNPACKED) throw new DocumentError("too_long");
        return true;
      },
    });
  } catch (cause) {
    if (cause instanceof DocumentError) throw cause;
    throw new DocumentError("corrupt", { cause });
  }
  return new Map(Object.entries(files).map(([name, content]) => [name, strFromU8(content)]));
}
