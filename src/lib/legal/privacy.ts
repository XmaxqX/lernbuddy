import { type LegalLocale, type LegalText, operator } from "./text";
import type { Processor } from "./processors";

export interface PrivacyFacts {
  minAge: number;
  processors: Processor[];
  googleSignIn: boolean;
}

const STRIPE = "https://stripe.com/legal/privacy-center";
const TURNSTILE = "https://www.cloudflare.com/turnstile-privacy-policy/";

/** Art. 13 GDPR. What depends on the settings is read from them. */
export function privacyPolicy(locale: LegalLocale, facts: PrivacyFacts): LegalText {
  return locale === "de" ? german(facts) : english(facts);
}

function uses({ processors }: PrivacyFacts) {
  const ids = new Set(processors.map(({ id }) => id));
  const does = (task: RegExp) => processors.some(({ tasks }) => tasks.some((line) => task.test(line)));
  return {
    groq: ids.has("groq"),
    google: ids.has("google"),
    elevenlabs: ids.has("elevenlabs"),
    /** Whoever hears what is said in a call. */
    listener: ids.has("elevenlabs") ? "ElevenLabs" : does(/Anrufe|calls/) ? "Google" : null,
    stripe: ids.has("stripe"),
    turnstile: does(/Turnstile/),
  };
}

const company = ({ name, place, tasks }: Processor) => ({ name: place ? `${name} (${place})` : name, text: tasks.join(" ") });

function german(facts: PrivacyFacts): LegalText {
  const { name, address, email } = operator("de");
  const { groq, google, elevenlabs, listener, stripe, turnstile } = uses(facts);
  const abroad = facts.processors.some(({ outsideEu }) => outsideEu);
  return {
    title: "Datenschutz",
    intro: "Was Lernbuddy speichert, wofür, wer mitarbeitet und wie du alles wieder loswirst.",
    sections: [
      { title: "Verantwortlich", paragraphs: [`${name}, ${address}`, `E-Mail: ${email}`] },
      {
        title: "Was wir speichern und wofür",
        items: [
          {
            name: "Konto",
            text: `Deine E-Mail-Adresse, damit du dich mit einem Code anmelden kannst.${
              facts.googleSignIn ? " Meldest du dich mit Google an, bekommen wir von dort auch deinen Namen und die Adresse deines Profilbilds." : ""
            } Grundlage ist der Vertrag mit dir (Art. 6 Abs. 1 lit. b DSGVO).`,
          },
          {
            name: "Lernen",
            text: "Dein Profil (Name, Klasse, Fächer, Ziele), deine Chats, die Mitschriften deiner Anrufe, dein Material, deine Notizen, Karteikarten, Prüfungen und dein Plan. Eine KI liest das, um dir zu antworten und einzuschätzen, was du schon kannst. Grundlage sind der Vertrag und deine Einwilligung beim Start (Art. 6 Abs. 1 lit. a und b DSGVO).",
          },
          {
            name: "Verbrauch",
            text: "Wie viele Nachrichten, Anrufminuten und Credits du verbrauchst, damit die Abrechnung stimmt und wir unsere Kosten kennen (Art. 6 Abs. 1 lit. b DSGVO).",
          },
          ...(stripe
            ? [
                {
                  name: "Einkäufe",
                  text: "Bestellnummer, Paket, Preis, Zeitpunkt und deine E-Mail-Adresse. Karten- und Kontodaten gibst du direkt bei Stripe ein, wir sehen sie nie. Grundlage sind der Vertrag und unsere Pflicht, Rechnungen aufzuheben (Art. 6 Abs. 1 lit. b und c DSGVO).",
                },
              ]
            : []),
          {
            name: "Sicherheit",
            text: `Ein Prüfwert deiner IP-Adresse, höchstens eine Stunde lang, damit niemand Lernbuddy mit Anfragen überschwemmt. Unser Webhoster führt außerdem für kurze Zeit Protokolle über Seitenaufrufe.${
              turnstile ? " Bei der Anmeldung prüft Cloudflare Turnstile anhand technischer Merkmale deines Browsers, ob dort ein Mensch sitzt." : ""
            } Grundlage ist unser berechtigtes Interesse an einem sicheren Betrieb (Art. 6 Abs. 1 lit. f DSGVO).`,
          },
        ],
      },
      {
        title: "Gespräche werden mitgeschrieben",
        paragraphs: [
          "Chats und Anrufe speichern wir als Text. Daraus macht eine KI deine Notizen, Karteikarten und Vorschläge für den Plan.",
          listener
            ? `Tonaufnahmen speichern wir nicht. Während eines Anrufs geht der Ton direkt von deinem Gerät an ${listener} und zurück, ohne über unsere Server zu laufen.`
            : "Tonaufnahmen speichern wir nicht.",
          "Schreib und sag nichts, was mit dem Lernen nichts zu tun hat und privat bleiben soll, etwa über Gesundheit, Religion oder andere Leute.",
        ],
      },
      {
        title: "Wer mitarbeitet",
        paragraphs: ["Diese Firmen verarbeiten Daten in unserem Auftrag, jede nur für ihre Aufgabe:"],
        items: facts.processors.map(company),
        closing:
          stripe || turnstile
            ? [
                `Einen Teil davon verarbeiten ${[stripe ? `[Stripe](${STRIPE})` : "", turnstile ? `[Cloudflare](${TURNSTILE})` : ""].filter(Boolean).join(" und ")} auch in eigener Verantwortung, zum Beispiel um Betrug oder Bots zu erkennen.`,
              ]
            : [],
      },
      {
        title: "Kein Training, keine Werbung",
        paragraphs: [
          "Mit deinen Texten, deinem Material und deiner Stimme werden keine KI-Modelle trainiert. Wir verwenden nur Zugänge, bei denen die Anbieter das ausschließen. Verkauft oder für Werbung verwendet wird nichts.",
        ],
      },
      ...(abroad
        ? [
            {
              title: "Daten außerhalb der EU",
              paragraphs: [
                "Gespeichert wird in Frankfurt. Um dir zu antworten, gehen deine Fragen, Fotos, Ausschnitte aus deinem Material und bei Anrufen deine Stimme auch in Länder außerhalb der EU, vor allem in die USA. Entweder gibt es dafür einen Angemessenheitsbeschluss der EU, für die USA das EU-US Data Privacy Framework, oder die Firma hat sich mit den Standardvertragsklauseln der EU verpflichtet (Art. 45 und 46 DSGVO). Eine Kopie bekommst du auf Anfrage.",
              ],
            },
          ]
        : []),
      {
        title: "Wie lange",
        points: [
          "Alles zum Lernen bleibt, solange es dein Konto gibt. Chats, Material, Notizen und Karteikarten kannst du jederzeit einzeln löschen.",
          "Löschst du dein Konto, ist alles sofort weg, auch deine Dateien. In Sicherungskopien der Datenbank steht es noch höchstens 7 Tage. Übrig bleiben Zahlen zu Verbrauch und Kosten, ohne Bezug zu dir.",
          ...(groq ? ["Groq speichert deine Fragen und die Antworten nicht."] : []),
          ...(google ? ["Google hebt Anfragen und Antworten für begrenzte Zeit auf, um Missbrauch zu erkennen und Gespräche nach einer Unterbrechung fortzusetzen."] : []),
          ...(elevenlabs ? ["ElevenLabs löscht Mitschriften nach 30 Tagen, oder sobald du dein Konto löschst."] : []),
          ...(stripe ? ["Rechnungen müssen wir sieben Jahre aufheben (§ 132 BAO), sie liegen bei Stripe. Widerrufe heben wir drei Jahre auf."] : []),
        ],
      },
      {
        title: "Cookies",
        paragraphs: ["Lernbuddy setzt nur Cookies, die es zum Funktionieren braucht: für deine Anmeldung, die Sprache und die Zeitzone. Kein Tracking, deshalb auch kein Cookie-Banner."],
      },
      {
        title: "Deine Rechte",
        paragraphs: [
          "In den [Einstellungen](/settings) kannst du alles als Datei herunterladen, deine Angaben ändern und dein Konto samt allen Daten löschen.",
          `Du hast das Recht auf Auskunft, Berichtigung, Löschung, Einschränkung und Übertragung deiner Daten. Der Verarbeitung aus berechtigtem Interesse kannst du widersprechen. Deine Einwilligung kannst du jederzeit für die Zukunft zurücknehmen, am einfachsten, indem du dein Konto löschst. Für alles andere schreib an ${email}.`,
          "Beschweren kannst du dich bei einer Datenschutzbehörde, in Österreich bei der [Datenschutzbehörde](https://dsb.gv.at), Barichgasse 40-42, 1030 Wien, in Deutschland bei der Behörde deines Bundeslandes.",
        ],
      },
      {
        title: "Was du angeben musst",
        paragraphs: [
          "Ohne E-Mail-Adresse gibt es kein Konto, und ohne Mitschriften kann sich Lernbuddy nichts merken. Alles andere ist freiwillig. Die KI schätzt deinen Lernstand ein, trifft aber keine Entscheidungen, die rechtliche Folgen für dich haben.",
          `Lernbuddy ist ab ${facts.minAge} Jahren.`,
        ],
      },
    ],
  };
}

function english(facts: PrivacyFacts): LegalText {
  const { name, address, email } = operator("en");
  const { groq, google, elevenlabs, listener, stripe, turnstile } = uses(facts);
  const abroad = facts.processors.some(({ outsideEu }) => outsideEu);
  return {
    title: "Privacy",
    intro: "What Lernbuddy stores, why, who else is involved, and how to get rid of all of it.",
    sections: [
      { title: "Who is responsible", paragraphs: [`${name}, ${address}`, `E-mail: ${email}`] },
      {
        title: "What we store and why",
        items: [
          {
            name: "Account",
            text: `Your e-mail address, so you can sign in with a code.${
              facts.googleSignIn ? " If you sign in with Google, we also get your name and the address of your profile picture from there." : ""
            } The basis is our contract with you (Art. 6(1)(b) GDPR).`,
          },
          {
            name: "Learning",
            text: "Your profile (name, grade, subjects, goals), your chats, the transcripts of your calls, your material, your notes, flashcards, exams and your plan. An AI reads this to answer you and to estimate what you already know. The basis is the contract and the consent you give at the start (Art. 6(1)(a) and (b) GDPR).",
          },
          {
            name: "Usage",
            text: "How many messages, call minutes and credits you use, so that the numbers are right and we know our costs (Art. 6(1)(b) GDPR).",
          },
          ...(stripe
            ? [
                {
                  name: "Purchases",
                  text: "Order number, pack, price, time and your e-mail address. You enter card and account details directly at Stripe, we never see them. The basis is the contract and our duty to keep invoices (Art. 6(1)(b) and (c) GDPR).",
                },
              ]
            : []),
          {
            name: "Security",
            text: `A check value of your IP address, for one hour at most, so that nobody can flood Lernbuddy with requests. Our web host also keeps logs of page views for a short time.${
              turnstile ? " At sign-in, Cloudflare Turnstile looks at technical features of your browser to tell whether a person is there." : ""
            } The basis is our legitimate interest in running the service safely (Art. 6(1)(f) GDPR).`,
          },
        ],
      },
      {
        title: "Sessions are transcribed",
        paragraphs: [
          "We store chats and calls as text. An AI turns them into your notes, flashcards and suggestions for your plan.",
          listener
            ? `We don't store audio. During a call, sound goes straight from your device to ${listener} and back, without passing through our servers.`
            : "We don't store audio.",
          "Don't write or say things that have nothing to do with learning and should stay private, for example about health, religion or other people.",
        ],
      },
      {
        title: "Who else is involved",
        paragraphs: ["These companies process data on our behalf, each only for its own task:"],
        items: facts.processors.map(company),
        closing:
          stripe || turnstile
            ? [
                `${[stripe ? `[Stripe](${STRIPE})` : "", turnstile ? `[Cloudflare](${TURNSTILE})` : ""].filter(Boolean).join(" and ")} also process${stripe && turnstile ? "" : "es"} part of it under their own responsibility, for example to detect fraud or bots.`,
              ]
            : [],
      },
      {
        title: "No training, no advertising",
        paragraphs: [
          "No AI models are trained with your texts, your material or your voice. We only use access for which the providers rule that out. Nothing is sold or used for advertising.",
        ],
      },
      ...(abroad
        ? [
            {
              title: "Data outside the EU",
              paragraphs: [
                "Data is stored in Frankfurt. To answer you, your questions, photos, passages from your material and, during calls, your voice also go to countries outside the EU, mainly to the USA. Either there is an adequacy decision of the EU, for the USA the EU-US Data Privacy Framework, or the company has committed to the EU's standard contractual clauses (Art. 45 and 46 GDPR). You can ask us for a copy.",
              ],
            },
          ]
        : []),
      {
        title: "For how long",
        points: [
          "Everything about learning stays as long as your account exists. You can delete single chats, documents, notes and flashcards at any time.",
          "When you delete your account, everything is gone right away, including your files. It remains in backups of the database for up to 7 days. What stays are numbers on usage and cost, with no link to you.",
          ...(groq ? ["Groq doesn't store your questions or the answers."] : []),
          ...(google ? ["Google keeps requests and answers for a limited time, to detect abuse and to continue calls after an interruption."] : []),
          ...(elevenlabs ? ["ElevenLabs deletes transcripts after 30 days, or as soon as you delete your account."] : []),
          ...(stripe ? ["We have to keep invoices for seven years (§ 132 BAO), they are stored at Stripe. We keep withdrawals for three years."] : []),
        ],
      },
      {
        title: "Cookies",
        paragraphs: ["Lernbuddy only sets cookies it needs to work: for your sign-in, the language and the time zone. No tracking, so no cookie banner either."],
      },
      {
        title: "Your rights",
        paragraphs: [
          "In the [settings](/settings) you can download everything as a file, change your details and delete your account with all its data.",
          `You have the right to access, correct, delete, restrict and transfer your data. You can object to processing based on legitimate interest. You can withdraw your consent for the future at any time, most easily by deleting your account. For everything else, write to ${email}.`,
          "You can complain to a data protection authority, in Austria the [Datenschutzbehörde](https://dsb.gv.at), Barichgasse 40-42, 1030 Vienna, in Germany the authority of your federal state.",
        ],
      },
      {
        title: "What you have to tell us",
        paragraphs: [
          "Without an e-mail address there is no account, and without transcripts Lernbuddy can't remember anything. Everything else is voluntary. The AI estimates how well you know a topic, but makes no decisions with legal effects for you.",
          `Lernbuddy is for people aged ${facts.minAge} and over.`,
        ],
      },
    ],
  };
}
