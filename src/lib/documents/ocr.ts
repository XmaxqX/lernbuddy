import "server-only";

import { mkdtemp, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import sharp from "sharp";

import { log } from "../log";

export interface PrintedText {
  text: string;
  /** False for handwriting, formulas and bad photos: a vision model reads those far better. */
  reliable: boolean;
}

type ReadPrint = (image: Uint8Array) => Promise<PrintedText>;

/**
 * Reads printed pages on our own server, without a model and without cost. On
 * clean print it is practically free of errors, on anything else it is not, so
 * its own confidence decides who reads the page.
 */
export async function withPrintReader<T>(run: (read: ReadPrint) => Promise<T>): Promise<T> {
  let worker: Promise<import("tesseract.js").Worker> | undefined;
  const read: ReadPrint = async (image) => {
    try {
      const grey = sharp(image).grayscale();
      // Backs of double-sided scans.
      if ((await grey.stats()).channels[0].stdev < 3) return { text: "", reliable: true };
      worker ??= start();
      // No contrast stretching: on a page with little text it takes the letters for noise and wipes them out.
      const input = await grey.png().toBuffer();
      const { data } = await (await worker).recognize(input, { rotateAuto: true }, { text: true, blocks: true });
      const words = (data.blocks ?? []).flatMap((block) => block.paragraphs.flatMap((part) => part.lines.flatMap((line) => line.words)));
      const doubtful = words.filter((word) => word.confidence < 60).length;
      const text = data.text.trim();
      return { text, reliable: isReliable({ text, confidence: data.confidence, words: words.length, doubtful }) };
    } catch (error) {
      log.warn("documents.print_reader_failed", { error });
      return { text: "", reliable: false };
    }
  };
  try {
    return await run(read);
  } finally {
    await worker?.then((it) => it.terminate()).catch(() => {});
  }
}

export const readPrint: ReadPrint = (image) => withPrintReader((read) => read(image));

/** Measured on test pages: clean print and very neat writing are at 89 and more without a doubtful word, bad photos at 73. */
export function isReliable({ text, confidence, words, doubtful }: { text: string; confidence: number; words: number; doubtful: number }): boolean {
  // Powers, roots and fractions come out wrong without the reader noticing: x² turns into x2.
  const formulas = text.match(/[=≈√∑∫≤≥±]/g)?.length ?? 0;
  return words >= 8 && confidence >= 86 && doubtful / words <= 0.08 && formulas < 2;
}

const LANGUAGES = ["deu", "eng"];

/** Tesseract wants all languages in one folder, npm delivers them in two. */
let folder: Promise<string> | undefined;
async function languageFolder() {
  const target = await mkdtemp(path.join(tmpdir(), "print-"));
  await Promise.all(
    LANGUAGES.map((code) => {
      const file = `${code}.traineddata.gz`;
      return symlink(path.join(process.cwd(), "node_modules/@tesseract.js-data", code, "4.0.0_best_int", file), path.join(target, file));
    }),
  );
  return target;
}

async function start() {
  const { createWorker, OEM } = await import("tesseract.js");
  const langPath = await (folder ??= languageFolder());
  const worker = await new Promise<import("tesseract.js").Worker>((resolve, reject) => {
    // When Tesseract can't start, it only tells the error handler and never settles its promise.
    createWorker(LANGUAGES, OEM.LSTM_ONLY, { langPath, cacheMethod: "none", errorHandler: reject }).then(resolve, reject);
  });
  // It prints notes for developers; they'd only clutter the log.
  await worker.setParameters({ debug_file: "/dev/null" } as Partial<import("tesseract.js").WorkerParams>);
  return worker;
}
