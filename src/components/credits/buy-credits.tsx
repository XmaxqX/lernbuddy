"use client";

import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { CREDIT_PACKS } from "@/lib/credit-packs";
import { cn } from "@/lib/utils";

/** Choose a pack, confirm the early start, go to Stripe. */
export function BuyCredits() {
  const t = useTranslations("credits");
  const errors = useTranslations("errors");
  const format = useFormatter();
  const [chosen, setChosen] = useState<number>(CREDIT_PACKS.find((pack) => pack.recommended)?.credits ?? CREDIT_PACKS[0].credits);
  const [startNow, setStartNow] = useState(false);
  const [opening, setOpening] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const euros = (cents: number) => format.number(cents / 100, { style: "currency", currency: "EUR" });
  const pack = CREDIT_PACKS.find(({ credits }) => credits === chosen) ?? CREDIT_PACKS[0];

  async function checkout() {
    if (!startNow) {
      setProblem(t("startNowMissing"));
      return;
    }
    setOpening(true);
    setProblem(null);
    try {
      const response = await fetch("/api/stripe/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ credits: pack.credits, startNow }),
      });
      const answer = (await response.json()) as { url?: string; error?: string };
      if (answer.url) {
        window.location.assign(answer.url);
        return; // stays busy until the page is gone
      }
      setProblem(answer.error === "tooFast" ? t("errorTooFast") : answer.error === "unauthorized" ? errors("unauthorized") : errors("unknown"));
    } catch {
      setProblem(errors("network"));
    }
    setOpening(false);
  }

  return (
    <div className="max-w-md">
      <fieldset className="sheet border-y" disabled={opening}>
        <legend className="sr-only">{t("buyTitle")}</legend>
        {CREDIT_PACKS.map(({ credits, cents, recommended }) => (
          <label
            key={credits}
            className="sheet-row cursor-pointer border-b last:border-b-0 hover:bg-muted/60 has-focus-visible:outline-3 has-focus-visible:-outline-offset-3 has-focus-visible:outline-ring"
          >
            <span className="flex justify-end py-4 pr-3">
              <input
                type="radio"
                name="pack"
                value={credits}
                checked={credits === pack.credits}
                onChange={() => setChosen(credits)}
                className="mt-1 size-5 accent-primary"
              />
            </span>
            <span className="flex items-baseline justify-between gap-3 py-3.5 pr-4 pl-3.5">
              <span>
                <span className={cn("font-semibold whitespace-nowrap", credits === pack.credits && "marked -mx-1 px-1")}>{t("packCredits", { count: credits })}</span>
                {recommended ? <span className="mx-2.5 inline-block rounded-sm bg-marker px-1.5 py-0.5 text-sm font-medium whitespace-nowrap">{t("recommended")}</span> : null}
                <span className="mt-0.5 block text-muted-foreground">{t("packEach", { price: euros(cents / credits) })}</span>
              </span>
              <span className="font-heading text-xl font-semibold whitespace-nowrap tabular-nums">{euros(cents)}</span>
            </span>
          </label>
        ))}
      </fieldset>

      <label className="mt-5 flex cursor-pointer items-start gap-3 leading-relaxed">
        <input
          type="checkbox"
          checked={startNow}
          onChange={(event) => {
            setStartNow(event.target.checked);
            setProblem(null);
          }}
          className="mt-1 size-5 shrink-0 accent-primary"
        />
        <span className="text-[0.95rem]">{t("startNow")}</span>
      </label>

      {problem ? (
        <p role="alert" className="mt-4 rounded-md bg-redpen-soft px-3 py-2.5 text-redpen">
          {problem}
        </p>
      ) : null}
      <Button size="lg" className="mt-5 w-full" disabled={opening} onClick={() => void checkout()}>
        {opening ? t("checkoutOpening") : t("checkout", { price: euros(pack.cents) })}
      </Button>
      <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
        {t.rich("checkoutNote", {
          terms: (text) => (
            <Link href="/agb" className="underline underline-offset-2">
              {text}
            </Link>
          ),
          withdrawal: (text) => (
            <Link href="/widerruf" className="underline underline-offset-2">
              {text}
            </Link>
          ),
        })}
      </p>
    </div>
  );
}
