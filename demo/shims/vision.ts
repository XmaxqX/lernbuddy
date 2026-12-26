import * as real from "../../src/lib/documents/vision";
import { session } from "../server/session";

/** Reading photos takes a model. Without one the demo says so instead of making up a text. */
export const transcribePage: typeof real.transcribePage = async (image, context) => {
  if (session.tutor === "ai") return real.transcribePage(image, context);
  return session.locale === "de"
    ? "In der Demo werden Fotos und Scans nur mit der echten KI gelesen."
    : "In the demo, photos and scans are only read by the real AI.";
};
