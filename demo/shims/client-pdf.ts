import type { PdfTextLayer } from "../../src/lib/documents/client-pdf";

/** In the demo, the "server" sits in the same browser and reads the PDF anyway. */
export async function readTextLayer(): Promise<PdfTextLayer | null> {
  return null;
}
