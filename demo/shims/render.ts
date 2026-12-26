import type * as real from "../../src/lib/documents/render";

/** The browser can draw a PDF page without help. */
export const withPageImages: typeof real.withPageImages = async (pdf, run) => {
  const { getDocumentProxy, renderPageAsImage } = await import("unpdf");
  const file = await getDocumentProxy(pdf.slice());
  try {
    return await run(async (number) => {
      const { width, height } = (await file.getPage(number)).getViewport({ scale: 1 });
      return renderPageAsImage(file, number, { scale: 1600 / Math.max(width, height), format: "jpeg", quality: 0.8 });
    });
  } finally {
    await file.loadingTask.destroy();
  }
};
