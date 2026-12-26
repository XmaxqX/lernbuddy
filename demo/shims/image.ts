import { DocumentError } from "@/lib/documents/types";

export const FOR_MODELS = { longEdge: 1600, quality: 80 };
export const FOR_PRINT = FOR_MODELS;

/** The browser turns and shrinks photos itself. */
export async function normalizeImage(bytes: Uint8Array<ArrayBuffer>): Promise<Uint8Array> {
  try {
    const picture = await createImageBitmap(new Blob([bytes]));
    const scale = Math.min(1, FOR_MODELS.longEdge / Math.max(picture.width, picture.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(picture.width * scale);
    canvas.height = Math.round(picture.height * scale);
    canvas.getContext("2d")?.drawImage(picture, 0, 0, canvas.width, canvas.height);
    const jpeg = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", FOR_MODELS.quality / 100));
    if (!jpeg) throw new Error("no picture");
    return new Uint8Array(await jpeg.arrayBuffer());
  } catch (cause) {
    throw new DocumentError("corrupt", { cause });
  }
}
