import type * as real from "../../src/lib/documents/first-bytes";
import { files } from "../server/db";

export const firstBytes: typeof real.firstBytes = async (path) => new Uint8Array((await files.get(path)?.slice(0, 4096).arrayBuffer()) ?? new ArrayBuffer(0));
