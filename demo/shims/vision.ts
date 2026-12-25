import * as real from "../../src/lib/documents/vision";
import { session } from "../server/session";

/** Reading photos takes a model. Without one the demo says so instead of making up a text. */
const text = () =>
  session.locale === "de"
    ? "In der Demo werden Fotos und Scans nur mit der echten KI gelesen."
    : "In the demo, photos and scans are only read by the real AI.";

export const transcribeImage: typeof real.transcribeImage = async (jpeg, context) =>
  session.tutor === "ai" ? real.transcribeImage(jpeg, context) : text();

/** The free models can't open PDFs, only pictures. */
export const transcribePdfPages: typeof real.transcribePdfPages = async (_pdf, pages) => new Map(pages.map((page) => [page, text()]));
