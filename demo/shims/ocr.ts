import type * as real from "../../src/lib/documents/ocr";

/** Text recognition runs on the server. In the demo every scan goes on to the model. */
export const readPrint: typeof real.readPrint = async () => ({ text: "", reliable: false });
export const withPrintReader: typeof real.withPrintReader = (run) => run(readPrint);
