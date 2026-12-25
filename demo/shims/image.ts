import { DocumentError } from "@/lib/documents/types";

const LONG_EDGE = 2048;

/** The browser turns and shrinks photos itself. */
export async function normalizeImage(bytes: Uint8Array<ArrayBuffer>): Promise<Uint8Array> {
  try {
    const picture = await createImageBitmap(new Blob([bytes]));
    const scale = Math.min(1, LONG_EDGE / Math.max(picture.width, picture.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(picture.width * scale);
    canvas.height = Math.round(picture.height * scale);
    canvas.getContext("2d")?.drawImage(picture, 0, 0, canvas.width, canvas.height);
    const jpeg = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.84));
    if (!jpeg) throw new Error("no picture");
    return new Uint8Array(await jpeg.arrayBuffer());
  } catch (cause) {
    throw new DocumentError("corrupt", { cause });
  }
}
