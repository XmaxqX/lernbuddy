import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";

import { LanguageSwitch } from "@/components/shell/language-switch";
import { Wordmark } from "@/components/shell/wordmark";
import { serverEnv } from "@/lib/env";
import { publicEnv } from "@/lib/public-env";

const aiNames = { "free-router": "Groq, Cerebras, Cloudflare Workers AI", gemini: "Google (Gemini API)", anthropic: "Anthropic (Claude API)", mock: "–" } as const;
const embeddingNames = { gemini: "Google (Gemini API)", mistral: "Mistral AI", mock: "–" } as const;
const voiceNames = { "gemini-live": "Google (Gemini API)", elevenlabs: "ElevenLabs", mock: "–" } as const;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("privacy");
  return { title: t("title") };
}

export default async function PrivacyPage() {
  const t = await getTranslations("privacy");
  const env = serverEnv();
  const ai = [...new Set([aiNames[env.AI_PROVIDER], embeddingNames[env.EMBEDDING_PROVIDER]])].join(", ");
  const sections = [
    { title: t("transcriptTitle"), body: t("transcriptBody") },
    { title: t("storedTitle"), body: t("storedBody") },
    { title: t("durationTitle"), body: t("durationBody") },
    { title: t("processorsTitle"), body: t("processorsBody", { ai, voice: voiceNames[env.VOICE_PROVIDER] }) },
    { title: t("rightsTitle"), body: t("rightsBody") },
    { title: t("operatorTitle"), body: publicEnv.operator || t("operatorMissing") },
    { title: t("contactTitle"), body: t("contactBody", { email: publicEnv.contactEmail || "–" }) },
  ];

  return (
    <>
      <header className="mx-auto flex w-full max-w-2xl items-center justify-between px-4 py-3">
        <Link href="/" className="rounded-md">
          <Wordmark />
        </Link>
        <LanguageSwitch />
      </header>
      <main className="mx-auto w-full max-w-2xl flex-1 px-4 pt-8 pb-16">
        <h1 className="text-4xl font-bold tracking-tight">{t("title")}</h1>
        <p className="mt-3 text-lg leading-relaxed">{t("intro")}</p>
        {sections.map((section) => (
          <section key={section.title} className="mt-8">
            <h2 className="text-xl font-semibold">{section.title}</h2>
            <p className="mt-1.5 leading-relaxed">{section.body}</p>
          </section>
        ))}
      </main>
    </>
  );
}
