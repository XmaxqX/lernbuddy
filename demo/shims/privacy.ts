import type * as real from "../../src/lib/legal/privacy";

/** The app's privacy policy would be wrong here: there is no server, and the free AI may learn from what people write. */
export const privacyPolicy: typeof real.privacyPolicy = (locale) =>
  locale === "de"
    ? {
        title: "Datenschutz in der Demo",
        intro: "Diese Demo läuft komplett in deinem Browser. Ein Konto gibt es nicht, und gespeichert wird nichts: Lädst du neu, ist alles weg.",
        sections: [
          {
            title: "Wenn die echte KI antwortet",
            paragraphs: [
              "Nur wenn du dich dafür entscheidest, gehen deine Nachrichten und Bilder an Kilo Gateway (kilo.ai) und die Anbieter der kostenlosen Modelle dort. Sie dürfen sie speichern und damit trainieren. Schreib deshalb nichts Privates hinein.",
            ],
          },
          { title: "Die Website", paragraphs: ["Sie liegt bei GitHub Pages. GitHub (USA) sieht dabei deine IP-Adresse."] },
          { title: "Die richtige App", paragraphs: ["Dort gelten andere Regeln, und die Demo-KI kommt darin nicht vor. Die Datenschutzerklärung dafür entsteht aus den Einstellungen des Servers."] },
        ],
      }
    : {
        title: "Privacy in the demo",
        intro: "This demo runs completely in your browser. There is no account and nothing is stored: reload the page, and everything is gone.",
        sections: [
          {
            title: "When the real AI answers",
            paragraphs: [
              "Only if you choose it, your messages and pictures go to Kilo Gateway (kilo.ai) and the providers of the free models there. They may store them and train on them. So don't write anything private.",
            ],
          },
          { title: "The website", paragraphs: ["It is hosted by GitHub Pages. GitHub (USA) sees your IP address."] },
          { title: "The real app", paragraphs: ["Different rules apply there, and the demo's AI isn't part of it. Its privacy policy is put together from the settings of the server."] },
        ],
      };
