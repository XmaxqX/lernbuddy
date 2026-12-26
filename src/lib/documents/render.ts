import "server-only";

import { FOR_PRINT } from "./image";
import { DocumentError } from "./types";

/** Runs with a function that turns a page (from 1) of the PDF into a JPEG. */
export async function withPageImages<T>(pdf: Uint8Array, run: (render: (page: number) => Promise<Uint8Array>) => Promise<T>): Promise<T> {
  const { getDocumentProxy, renderPageAsImage } = await import("unpdf");
  const document = await getDocumentProxy(pdf.slice()).catch((cause: unknown) => {
    throw new DocumentError("corrupt", { cause });
  });
  try {
    return await run(async (number) => {
      const { width, height } = (await document.getPage(number)).getViewport({ scale: 1 });
      return renderPageAsImage(document, number, {
        canvasImport: () => import("@napi-rs/canvas"),
        scale: FOR_PRINT.longEdge / Math.max(width, height),
        format: "jpeg",
        quality: FOR_PRINT.quality / 100,
      });
    });
  } finally {
    await document.loadingTask.destroy();
  }
}
