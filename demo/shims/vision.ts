import { session } from "../server/session";

/** Reading photos takes a model. The demo says so instead of making up a text. */
const text = () =>
  session.locale === "de"
    ? "In der Demo werden Fotos und Scans nicht wirklich gelesen."
    : "Photos and scans aren't really read in the demo.";

export const transcribeImage = async () => text();
export const transcribePdfPages = async (_pdf: Uint8Array, pages: number[]) => new Map(pages.map((page) => [page, text()]));
