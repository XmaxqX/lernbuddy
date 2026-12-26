import { CREDIT_PACKS } from "../credit-packs";
import { WITHDRAWAL_PATH } from "./withdrawal";
import { type LegalLocale, type LegalText, operator } from "./text";

interface TermsFacts {
  minAge: number;
  /** Credits can be bought with real money. */
  sells: boolean;
}

/** Terms for students, written for an operator in Austria. */
export function terms(locale: LegalLocale, facts: TermsFacts): LegalText {
  return locale === "de" ? german(facts) : english(facts);
}

const prices = (locale: LegalLocale) => {
  const euros = new Intl.NumberFormat(locale === "de" ? "de-DE" : "en-IE", { style: "currency", currency: "EUR" });
  const word = (credits: number) => (locale === "de" ? (credits === 1 ? "Credit" : "Credits") : credits === 1 ? "credit" : "credits");
  return CREDIT_PACKS.map(({ credits, cents }) => `${credits} ${word(credits)}: ${euros.format(cents / 100)}`).join(", ");
};

function german({ minAge, sells }: TermsFacts): LegalText {
  const { name, address, email } = operator("de");
  return {
    title: "Nutzungsbedingungen (AGB)",
    intro: "Was du von Lernbuddy bekommst, was es kostet und was wir voneinander erwarten.",
    sections: [
      {
        title: "Wer mit wem",
        paragraphs: [
          `Diese Bedingungen gelten zwischen dir und ${name}, ${address}, E-Mail ${email} („wir“). Du nimmst sie an, wenn du ein Konto anlegst. Vertragssprachen sind Deutsch und Englisch.`,
        ],
      },
      {
        title: "Was Lernbuddy ist",
        paragraphs: [
          "Ein KI-Tutor: Du kannst mit ihm chatten und telefonieren, Material hochladen und bekommst Notizen, Karteikarten und Vorschläge für deinen Lernplan.",
          "Lernbuddy ist eine KI und kann Fehler machen. Prüf Wichtiges nach, vor allem vor einer Prüfung. Lernbuddy ersetzt keinen Unterricht, und wir versprechen keine bestimmten Noten.",
        ],
      },
      {
        title: "Dein Konto",
        paragraphs: [
          `Du musst mindestens ${minAge} Jahre alt sein. Dein Konto ist nur für dich, gib den Zugang nicht weiter.`,
          "Du kannst dein Konto jederzeit in den [Einstellungen](/settings) löschen. Damit endet der Vertrag. Alles darin ist dann weg, auch übrige Credits.",
        ],
      },
      {
        title: "Was gratis ist",
        paragraphs: [
          "Chat, Material, Notizen, Karteikarten und Plan kosten nichts. Damit das für alle so bleibt, gibt es Obergrenzen pro Minute und pro Tag, und wenn sehr viel los ist, kann eine Antwort ausbleiben. Den kostenlosen Teil können wir ändern oder einstellen.",
        ],
      },
      {
        title: "Anrufe und Credits",
        points: [
          "Ein Credit ist ein Anruf bis 60 Minuten.",
          "Reißt die Verbindung ab, steht die Uhr. Du hast 10 Minuten, um weiterzumachen.",
          "Kommt ein Anruf nicht zustande oder bricht er in den ersten 3 Minuten aus technischen Gründen ab, bekommst du den Credit automatisch zurück.",
          "Legst du selbst früher auf, ist der Credit verbraucht.",
          "Credits verfallen nicht. Du kannst sie nicht weitergeben oder in Geld umtauschen. Dein Widerrufsrecht und deine Rechte bei Mängeln bleiben davon unberührt.",
        ],
      },
      ...(sells
        ? [
            {
              title: "Kaufen",
              paragraphs: [
                `Preise: ${prices("de")}. Das sind Endpreise, eine allfällige Umsatzsteuer ist enthalten.`,
                "Du wählst ein Paket, verlangst, dass die Credits sofort bereitstehen, und kommst auf die Bezahlseite von Stripe. Bis zum Bezahlen kannst du alles ändern oder abbrechen. Mit dem Bezahlen bestellst du verbindlich. Der Vertrag kommt zustande, sobald die Zahlung da ist und wir dir die Credits gutschreiben.",
                "Du bekommst eine Bestätigung mit allen Vertragsdaten und der Widerrufsbelehrung per E-Mail. Welche Zahlungsarten es gibt, siehst du auf der Bezahlseite.",
              ],
            },
            {
              title: "Widerruf",
              paragraphs: [
                `Du kannst einen Kauf innerhalb von 14 Tagen ohne Begründung widerrufen, am schnellsten unter [Vertrag widerrufen](${WITHDRAWAL_PATH}). Dort steht auch die ganze Belehrung. Anrufe, die du mit den Credits schon gemacht hast, bezahlst du anteilig. Sind alle Credits verbraucht, ist der Vertrag erfüllt und das Widerrufsrecht erloschen.`,
              ],
            },
          ]
        : []),
      {
        title: "Dein Material",
        paragraphs: [
          "Was du hochlädst und schreibst, gehört dir. Wir dürfen es speichern und von der KI verarbeiten lassen, um dir zu helfen, und für nichts anderes. Lade nur hoch, was du verwenden darfst, und keine privaten Daten anderer Leute.",
        ],
      },
      {
        title: "Was nicht geht",
        paragraphs: [
          "Verboten sind rechtswidrige Inhalte, Angriffe auf Lernbuddy, automatische Abfragen und das Umgehen der Grenzen. Verwende Lernbuddy auch nicht in Prüfungen, in denen das nicht erlaubt ist.",
          "Bei schweren oder wiederholten Verstößen können wir dein Konto sperren. Wenn es möglich ist, schreiben wir dir vorher. Gekaufte Credits, die du noch nicht verbraucht hast, zahlen wir dann zurück.",
        ],
      },
      {
        title: "Wenn etwas nicht funktioniert",
        paragraphs: [
          `Schreib an ${email}. Für bezahlte Leistungen gelten die gesetzlichen Rechte bei Mängeln.`,
          "Wir haften unbeschränkt bei Vorsatz und grober Fahrlässigkeit, bei Personenschäden und überall, wo das Gesetz es verlangt. Bei leichter Fahrlässigkeit haften wir nur, wenn wir eine wesentliche Pflicht aus dem Vertrag verletzen, und nur für den Schaden, mit dem man dabei rechnen muss.",
          "Stellen wir Lernbuddy ein, sagen wir es dir mindestens 30 Tage vorher und zahlen gekaufte, unverbrauchte Credits zurück.",
        ],
      },
      {
        title: "Änderungen und Recht",
        paragraphs: [
          "Für jeden Kauf gelten die Bedingungen vom Tag des Kaufs. Eine neue Fassung gilt für dein bestehendes Konto erst, wenn du ihr zustimmst.",
          "Es gilt österreichisches Recht. Wohnst du in einem anderen Land der EU, bleibt dir der Schutz, den das Verbraucherrecht dort zwingend vorschreibt. Zuständig sind die Gerichte, die das Gesetz vorsieht.",
        ],
      },
    ],
  };
}

function english({ minAge, sells }: TermsFacts): LegalText {
  const { name, address, email } = operator("en");
  return {
    title: "Terms of use",
    intro: "What you get from Lernbuddy, what it costs and what we expect from each other.",
    sections: [
      {
        title: "Who with whom",
        paragraphs: [
          `These terms apply between you and ${name}, ${address}, e-mail ${email} (“we”). You accept them when you create an account. The contract can be made in German or English.`,
        ],
      },
      {
        title: "What Lernbuddy is",
        paragraphs: [
          "An AI tutor: you can chat with it and call it, upload material, and you get notes, flashcards and suggestions for your study plan.",
          "Lernbuddy is an AI and can make mistakes. Check what matters, especially before an exam. Lernbuddy doesn't replace school, and we don't promise any particular grades.",
        ],
      },
      {
        title: "Your account",
        paragraphs: [
          `You have to be at least ${minAge} years old. Your account is only for you, don't share access to it.`,
          "You can delete your account in the [settings](/settings) at any time. That ends the contract. Everything in it is gone then, including remaining credits.",
        ],
      },
      {
        title: "What is free",
        paragraphs: [
          "Chat, material, notes, flashcards and plan cost nothing. To keep it that way for everybody, there are limits per minute and per day, and at very busy times an answer may not come. We can change or end the free part.",
        ],
      },
      {
        title: "Calls and credits",
        points: [
          "One credit is one call of up to 60 minutes.",
          "If the connection drops, the clock stops. You have 10 minutes to continue.",
          "If a call doesn't get through, or breaks off for technical reasons in the first 3 minutes, you get the credit back automatically.",
          "If you hang up early yourself, the credit is used.",
          "Credits don't expire. You can't pass them on or exchange them for money. This doesn't affect your right of withdrawal or your rights if something is defective.",
        ],
      },
      ...(sells
        ? [
            {
              title: "Buying",
              paragraphs: [
                `Prices: ${prices("en")}. These are final prices, including VAT where it applies.`,
                "You choose a pack, ask for the credits to be ready right away, and get to Stripe's payment page. You can change or cancel everything until you pay. By paying you place a binding order. The contract is made as soon as the payment has arrived and we add the credits.",
                "You get a confirmation with all details of the contract and the instructions on withdrawal by e-mail. The payment page shows which payment methods there are.",
              ],
            },
            {
              title: "Withdrawal",
              paragraphs: [
                `You can withdraw from a purchase within 14 days without giving a reason, fastest under [Withdraw from contract](${WITHDRAWAL_PATH}). The complete instructions are there, too. You pay a share for calls you have already made with the credits. Once all credits are used, the contract is fulfilled and the right of withdrawal has ended.`,
              ],
            },
          ]
        : []),
      {
        title: "Your material",
        paragraphs: [
          "What you upload and write belongs to you. We may store it and have the AI process it to help you, and for nothing else. Only upload what you are allowed to use, and no private data of other people.",
        ],
      },
      {
        title: "What isn't allowed",
        paragraphs: [
          "Illegal content, attacks on Lernbuddy, automated requests and getting around the limits. Don't use Lernbuddy in exams that don't allow it either.",
          "In case of serious or repeated violations we can block your account. If possible, we write to you first. We then pay back credits you bought and haven't used.",
        ],
      },
      {
        title: "If something doesn't work",
        paragraphs: [
          `Write to ${email}. For paid services, the statutory rights in case of defects apply.`,
          "Our liability is unlimited for intent and gross negligence, for personal injury and wherever the law requires it. For slight negligence we are only liable if we breach an essential duty of the contract, and only for the damage that can be expected in such a case.",
          "If we shut Lernbuddy down, we tell you at least 30 days in advance and pay back credits you bought and haven't used.",
        ],
      },
      {
        title: "Changes and law",
        paragraphs: [
          "The terms of the day of purchase apply to every purchase. A new version only applies to your existing account once you agree to it.",
          "Austrian law applies. If you live in another EU country, you keep the protection that mandatory consumer law gives you there. The courts named by the law have jurisdiction.",
        ],
      },
    ],
  };
}
