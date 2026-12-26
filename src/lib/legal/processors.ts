import "server-only";

import { listRoutes } from "../ai/free-router";
import { billingEnabled } from "../billing/enabled";
import { type ServerEnv, serverEnv } from "../env";
import { turnstileEnabled } from "../turnstile";
import { filled, type LegalLocale } from "./text";

/** A company that gets to see personal data, and what for. */
export interface Processor {
  id: string;
  name: string;
  /** Seat of the company and, if it is somewhere else, where the data is. */
  place: string;
  tasks: string[];
  outsideEu: boolean;
}

type Words = Record<LegalLocale, string>;

const COMPANIES = {
  supabase: { name: "Supabase Pte. Ltd.", place: { de: "Singapur, Daten in Frankfurt", en: "Singapore, data in Frankfurt" }, outsideEu: true },
  vercel: { name: "Vercel Inc.", place: { de: "USA, Server in Frankfurt", en: "USA, servers in Frankfurt" }, outsideEu: true },
  groq: { name: "Groq UK Limited, Groq, Inc.", place: { de: "Großbritannien und USA", en: "United Kingdom and USA" }, outsideEu: true },
  cerebras: { name: "Cerebras Systems Inc.", place: { de: "USA", en: "USA" }, outsideEu: true },
  cloudflare: { name: "Cloudflare, Inc.", place: { de: "USA", en: "USA" }, outsideEu: true },
  google: { name: "Google Cloud EMEA Limited", place: { de: "Irland, Verarbeitung auch in den USA", en: "Ireland, processing also in the USA" }, outsideEu: true },
  mistral: { name: "Mistral AI", place: { de: "Frankreich", en: "France" }, outsideEu: false },
  anthropic: { name: "Anthropic Ireland, Limited", place: { de: "Irland, Verarbeitung auch in den USA", en: "Ireland, processing also in the USA" }, outsideEu: true },
  elevenlabs: { name: "Eleven Labs Inc.", place: { de: "USA", en: "USA" }, outsideEu: true },
  stripe: { name: "Stripe Payments Europe, Limited", place: { de: "Irland, Verarbeitung auch in den USA", en: "Ireland, processing also in the USA" }, outsideEu: true },
  resend: { name: "Resend (Plus Five Five, Inc.)", place: { de: "USA", en: "USA" }, outsideEu: true },
  brevo: { name: "Brevo", place: { de: "Frankreich", en: "France" }, outsideEu: false },
} satisfies Record<string, { name: string; place: Words; outsideEu: boolean }>;
type Company = keyof typeof COMPANIES;

const TASKS = {
  data: { de: "Speichert Datenbank, Anmeldung und Dateien.", en: "Stores database, sign-in and files." },
  hosting: { de: "Betreibt die Website.", en: "Runs the website." },
  answers: { de: "Beantwortet Fragen im Chat, liest Fotos und schreibt Notizen.", en: "Answers questions in the chat, reads photos and writes notes." },
  standIn: { de: "Springt im Chat ein, wenn die anderen ausgelastet sind.", en: "Helps out in the chat when the others are busy." },
  search: { de: "Findet passende Stellen in deinem Material.", en: "Finds matching passages in your material." },
  calls: { de: "Führt die Anrufe.", en: "Handles the calls." },
  payments: { de: "Wickelt Zahlungen ab und stellt Rechnungen aus.", en: "Handles payments and issues invoices." },
  bots: { de: "Erkennt Bots bei der Anmeldung (Turnstile).", en: "Detects bots at sign-in (Turnstile)." },
  mail: { de: "Verschickt Anmeldecodes und Bestätigungen.", en: "Sends sign-in codes and confirmations." },
} satisfies Record<string, Words>;

/** Read from the settings, so the privacy policy can't fall behind what the app really does. */
export function listProcessors(locale: LegalLocale, env: ServerEnv = serverEnv(), system: { VERCEL?: string } = process.env as { VERCEL?: string }): Processor[] {
  const found = new Map<string, Processor>();
  const add = (company: Company, ...tasks: (keyof typeof TASKS)[]) => {
    const { name, place, outsideEu } = COMPANIES[company];
    const entry = found.get(company) ?? { id: company, name, place: place[locale], tasks: [], outsideEu };
    entry.tasks.push(...tasks.map((task) => TASKS[task][locale]));
    found.set(company, entry);
  };

  add("supabase", "data");
  if (system.VERCEL) add("vercel", "hosting");
  else {
    const name = filled(env.HOSTING_PROVIDER ?? "", "HOSTING_PROVIDER", locale);
    found.set("hosting", { id: "hosting", name, place: "", tasks: [TASKS.hosting[locale]], outsideEu: false });
  }

  if (env.AI_PROVIDER === "gemini") add("google", "answers");
  if (env.AI_PROVIDER === "anthropic") add("anthropic", "answers");
  if (env.AI_PROVIDER === "free-router") {
    const companies = new Set(listRoutes(env).map(({ id }) => id.split(":")[0].replace("gemini", "google") as Company));
    for (const [index, company] of [...companies].entries()) add(company, index === 0 ? "answers" : "standIn");
  }
  if (env.EMBEDDING_PROVIDER !== "mock") add(env.EMBEDDING_PROVIDER === "gemini" ? "google" : "mistral", "search");
  if (env.VOICE_PROVIDER === "gemini-live") add("google", "calls");
  if (env.VOICE_PROVIDER === "elevenlabs") add("elevenlabs", "calls");

  if (billingEnabled()) add("stripe", "payments");
  if (turnstileEnabled()) add("cloudflare", "bots");
  const mailServer = hostOf(env.SMTP_URL);
  if (mailServer.endsWith("resend.com")) add("resend", "mail");
  else if (mailServer.endsWith("brevo.com")) add("brevo", "mail");
  else if (mailServer) found.set("mail", { id: "mail", name: mailServer, place: "", tasks: [TASKS.mail[locale]], outsideEu: false });
  return [...found.values()];
}

function hostOf(url: string | undefined): string {
  try {
    return url ? new URL(url).hostname : "";
  } catch {
    return "";
  }
}
