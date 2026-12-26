"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";

import { giveConsent } from "@/app/actions/welcome";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";

/** The only step nobody can skip. */
export function Consent({ minAge, onDone }: { minAge: number; onDone: () => void }) {
  const t = useTranslations("welcome");
  const [age, setAge] = useState(false);
  const [transcripts, setTranscripts] = useState(false);
  const [failed, setFailed] = useState(false);
  const [pending, startTransition] = useTransition();

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        startTransition(async () => {
          const result = await giveConsent().catch(() => ({ ok: false }));
          if (result.ok) onDone();
          else setFailed(true);
        });
      }}
    >
      <h1 className="text-3xl font-bold tracking-tight">{t("consentTitle")}</h1>
      <p className="mt-3 leading-relaxed">{t("consentIntro")}</p>
      <ul className="mt-4 flex list-disc flex-col gap-2.5 pl-5 leading-relaxed marker:text-redpen">
        <li>{t("consentPoint1")}</li>
        <li>
          {t("consentPoint2")}{" "}
          <Link href="/datenschutz" target="_blank" className="text-primary underline underline-offset-4">
            {t("consentMore")}
          </Link>
        </li>
        <li>{t("consentPoint3")}</li>
      </ul>
      <div className="mt-6 flex flex-col border-y">
        <label className="flex min-h-14 cursor-pointer items-center gap-3 border-b py-3">
          <Checkbox checked={age} onCheckedChange={(checked) => setAge(checked === true)} />
          <span>
            {t("consentAge", { age: String(minAge) })} {minAge < 18 ? t("consentParents") : null}
          </span>
        </label>
        <label className="flex min-h-14 cursor-pointer items-center gap-3 py-3">
          <Checkbox checked={transcripts} onCheckedChange={(checked) => setTranscripts(checked === true)} />
          <span>{t("consentTranscripts")}</span>
        </label>
      </div>
      {failed ? (
        <p role="alert" className="mt-4 text-redpen">
          {t("failed")}
        </p>
      ) : null}
      <Button type="submit" size="lg" className="mt-6 w-full" disabled={!age || !transcripts || pending}>
        {t("consentContinue")}
      </Button>
      <p className="mt-3 text-sm text-muted-foreground">
        {t.rich("consentTerms", {
          terms: (text) => (
            <Link href="/agb" target="_blank" className="underline underline-offset-4">
              {text}
            </Link>
          ),
        })}
      </p>
    </form>
  );
}
