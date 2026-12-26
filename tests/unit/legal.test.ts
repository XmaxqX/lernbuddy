import { beforeEach, describe, expect, it, vi } from "vitest";

import { getMessages } from "@/i18n/messages";
import type { ServerEnv } from "@/lib/env";
import { imprint } from "@/lib/legal/imprint";
import { privacyPolicy } from "@/lib/legal/privacy";
import { listProcessors } from "@/lib/legal/processors";
import { terms } from "@/lib/legal/terms";
import type { LegalText } from "@/lib/legal/text";
import { withdrawalForm, withdrawalInstructions } from "@/lib/legal/withdrawal";
import { acknowledgement, asOrderNumber, refundFor, withdrawalInput } from "@/lib/legal/withdrawals";

const on = vi.hoisted(() => ({ billing: false, turnstile: false }));
vi.mock("@/lib/billing/enabled", () => ({ billingEnabled: () => on.billing }));
vi.mock("@/lib/turnstile", () => ({ turnstileEnabled: () => on.turnstile }));
beforeEach(() => Object.assign(on, { billing: false, turnstile: false }));

const settings = (values: Partial<ServerEnv>) =>
  ({ AI_PROVIDER: "free-router", EMBEDDING_PROVIDER: "gemini", VOICE_PROVIDER: "gemini-live", PAID_FALLBACK_PROVIDER: "gemini", GROQ_PLAN: "free", ...values }) as ServerEnv;
const ids = (values: Partial<ServerEnv>, vercel = true) => listProcessors("de", settings(values), vercel ? { VERCEL: "1" } : {}).map(({ id }) => id);
const plain = (text: LegalText) => JSON.stringify(text);

describe("who gets to see personal data", () => {
  it("is exactly what is switched on", () => {
    expect(ids({ GROQ_API_KEY: "x", GEMINI_API_KEY: "x" })).toEqual(["supabase", "vercel", "groq", "google"]);
    Object.assign(on, { billing: true, turnstile: true });
    expect(ids({ GROQ_API_KEY: "x", CEREBRAS_API_KEY: "x", GEMINI_API_KEY: "x", SMTP_URL: "smtps://resend:re_1@smtp.resend.com:465" })).toEqual([
      "supabase",
      "vercel",
      "groq",
      "cerebras",
      "google",
      "stripe",
      "cloudflare",
      "resend",
    ]);
    expect(ids({ AI_PROVIDER: "anthropic", EMBEDDING_PROVIDER: "mistral", VOICE_PROVIDER: "elevenlabs" }).slice(2, 5)).toEqual(["anthropic", "mistral", "elevenlabs"]);
  });

  it("stays in the EU with the settings for under-18s", () => {
    const list = listProcessors("de", settings({ EU_MINOR_SAFE: true, MISTRAL_API_KEY: "x", GROQ_API_KEY: "x", EMBEDDING_PROVIDER: "mistral", VOICE_PROVIDER: "mock" }), { VERCEL: "1" });
    expect(list.map(({ id }) => id)).toEqual(["supabase", "vercel", "mistral"]);
    expect(list.at(-1)?.outsideEu).toBe(false);
  });

  it("names one company once, with everything it does", () => {
    const google = listProcessors("de", settings({ PAID_FALLBACK_ENABLED: true, GROQ_API_KEY: "x", GEMINI_API_KEY: "x" }), {}).find(({ id }) => id === "google");
    expect(google?.tasks).toHaveLength(3);
  });
});

describe("the legal pages", () => {
  const policy = (locale: "de" | "en") =>
    privacyPolicy(locale, { minAge: 18, googleSignIn: false, processors: listProcessors(locale, settings({ GROQ_API_KEY: "x" }), { VERCEL: "1" }) });

  it("say the same in both languages", () => {
    on.billing = true;
    for (const write of [imprint, policy, (locale: "de" | "en") => terms(locale, { minAge: 18, sells: true })]) {
      const [de, en] = [write("de"), write("en")];
      const shape = ({ sections }: LegalText) => sections.map(({ paragraphs, items, points, closing }) => [paragraphs, items, points, closing].map((part) => part?.length ?? 0));
      expect(shape(en)).toEqual(shape(de));
    }
  });

  it("show what is still missing instead of hiding it", () => {
    expect(plain(imprint("de"))).toContain("NEXT_PUBLIC_OPERATOR_ADDRESS");
    expect(plain(policy("de"))).toContain("NEXT_PUBLIC_CONTACT_EMAIL");
    expect(ids({}, false)).toContain("hosting");
    expect(listProcessors("de", settings({}), {}).find(({ id }) => id === "hosting")?.name).toContain("HOSTING_PROVIDER");
  });

  it("only talk about buying when there is something to buy", () => {
    expect(plain(terms("de", { minAge: 18, sells: false }))).not.toContain("Stripe");
    expect(plain(terms("de", { minAge: 18, sells: true }))).toMatch(/1 Credit: 4,99\s€, 5 Credits: 19,99\s€, 10 Credits: 34,99\s€/);
    expect(plain(policy("de"))).not.toContain("Stripe");
  });
});

describe("the withdrawal function", () => {
  it("uses the words of the law", () => {
    const { legal } = getMessages("de");
    expect(legal.withdraw).toBe("Vertrag widerrufen");
    expect(legal.confirm).toBe("Widerruf bestätigen");
    expect(plain(withdrawalInstructions("de"))).toContain("binnen vierzehn Tagen ohne Angabe von Gründen");
    expect(withdrawalForm("de").title).toBe("Muster-Widerrufsformular");
  });

  const given = { name: " Mia  Muster ", orderNumber: "LB-1A2B3C4D", credits: null, email: "mia@example.at" };

  it("takes what people write and nothing that would misuse our e-mails", () => {
    expect(withdrawalInput.parse(given).name).toBe("Mia Muster");
    expect(withdrawalInput.safeParse({ ...given, name: "Gewinn! https://evil.example" }).success).toBe(false);
    expect(withdrawalInput.safeParse({ ...given, orderNumber: "www.evil.example" }).success).toBe(false);
    expect(withdrawalInput.safeParse({ ...given, name: "x".repeat(101) }).success).toBe(false);
    expect(withdrawalInput.safeParse({ ...given, email: "mia" }).success).toBe(false);
    expect(withdrawalInput.safeParse({ ...given, credits: 0 }).success).toBe(false);
  });

  it("recognises the order however it is typed", () => {
    for (const typed of ["LB-1A2B3C4D", "lb 1a2b 3c4d", "1a2b3c4d", " LB–1A2B3C4D."]) expect(asOrderNumber(typed)).toBe("LB-1A2B3C4D");
    expect(asOrderNumber("Rechnung 12")).toBe("RECHNUNG12");
  });

  it("confirms content, date and time, and only that it arrived", () => {
    const { subject, text } = acknowledgement({ ...given, name: "Mia Muster", credits: 3 }, "2027-01-11T16:05:09Z", "de");
    expect(subject).toContain("LB-1A2B3C4D");
    expect(text).toContain("11. Jänner 2027 um 17:05:09");
    expect(text).toContain("3 Credits aus der Bestellung LB-1A2B3C4D");
    expect(text).toContain("bestätigt nur, dass er bei uns angekommen ist");
    expect(acknowledgement(withdrawalInput.parse(given), "2027-01-11T16:05:09Z", "en").text).toContain("11 January 2027 at 17:05:09");
  });

  it("gives back what wasn't used, at the price it was bought for", () => {
    const order = { credits: 5, cents: 1999, refunded: 0 };
    expect(refundFor({ order, wanted: null, balance: 5 })).toEqual({ credits: 5, cents: 1999 });
    expect(refundFor({ order, wanted: null, balance: 3 })).toEqual({ credits: 3, cents: 1199 });
    expect(refundFor({ order, wanted: 2, balance: 9 })).toEqual({ credits: 2, cents: 800 });
    expect(refundFor({ order: { ...order, refunded: 4 }, wanted: null, balance: 9 })).toEqual({ credits: 1, cents: 400 });
    expect(refundFor({ order, wanted: null, balance: 0 })).toEqual({ credits: 0, cents: 0 });
  });
});
