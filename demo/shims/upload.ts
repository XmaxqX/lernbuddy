import { fileExtension, MAX_FILE_BYTES } from "@/lib/documents/types";

import { UploadError } from "../../src/lib/upload";
import { files, ME } from "../server/db";

export { friendlyName, UploadError } from "../../src/lib/upload";

/** The file stays in this browser tab. */
export async function uploadToStorage(
  file: File,
  { folder, onProgress }: { folder: "documents" | "chat"; onProgress?: (percent: number) => void },
): Promise<string> {
  const extension = fileExtension(file.name);
  if (!extension) throw new UploadError("wrong_type");
  if (file.size > MAX_FILE_BYTES) throw new UploadError("too_big");
  for (const percent of [20, 55, 85, 100]) {
    await new Promise((resolve) => setTimeout(resolve, 120));
    onProgress?.(percent);
  }
  const path = `${ME}/${folder}/${crypto.randomUUID()}.${extension}`;
  files.set(path, file);
  return path;
}
