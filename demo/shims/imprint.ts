import type * as real from "../../src/lib/legal/imprint";

declare const __REPOSITORY__: string;

/** Nobody sells anything here, so there is no operator to name. The real page is filled from the settings. */
export const imprint: typeof real.imprint = (locale) => {
  const code = __REPOSITORY__ ? `[GitHub](${__REPOSITORY__})` : "GitHub";
  return locale === "de"
    ? {
        title: "Impressum der Demo",
        intro: "Das ist nur eine Demo. Sie zeigt, wie Lernbuddy aussieht, und verkauft nichts.",
        sections: [
          { title: "Wer dahintersteckt", paragraphs: [`Wer die Demo gebaut hat und wie man sich meldet, steht auf ${code}.`] },
          { title: "In der richtigen App", paragraphs: ["Dort stehen hier Name, Anschrift und Kontakt des Betreibers, wie es das Gesetz verlangt."] },
        ],
      }
    : {
        title: "Legal notice of the demo",
        intro: "This is only a demo. It shows what Lernbuddy looks like and sells nothing.",
        sections: [
          { title: "Who is behind it", paragraphs: [`Who built the demo and how to get in touch is on ${code}.`] },
          { title: "In the real app", paragraphs: ["The name, address and contact details of the operator are here, as the law requires."] },
        ],
      };
};
