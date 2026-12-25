"use client";

import { Check } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { Button } from "@/components/ui/button";

/** A solved exercise with the second solution missing. The tutor only ever asks. */
export function MarginDemo() {
  const t = useTranslations("landing");
  const [step, setStep] = useState(0);
  const hints = [t("demoHint1"), t("demoHint2"), t("demoHint3")];
  const solved = step === hints.length;

  return (
    <section aria-label={t("demoLabel")} className="paper-grid border-y">
      <div className="sheet mx-auto w-full max-w-3xl md:border-x">
        <div className="sheet-row">
          <span className="pt-4 pr-3 text-right text-sm text-muted-foreground">1a</span>
          <p className="pt-3.5 pl-4 font-medium">{t("demoTask")}</p>
        </div>

        <div className="sheet-row">
          <div aria-hidden className="flex flex-col items-end justify-end pr-3 pb-3 text-redpen">
            {solved ? <Check className="size-7 text-correct" strokeWidth={3} /> : <span className="font-heading text-3xl leading-none font-bold">?</span>}
          </div>
          <div className="overflow-hidden pt-3 pb-3 pl-4 font-hand text-[1.35rem] leading-[2.5rem] text-primary md:text-2xl md:leading-[2.5rem]">
            <p>
              x<Squared /> − 6x + 5 = 0
            </p>
            <p>
              (x − 3)<Squared /> = 4
            </p>
            <p>{solved ? "x − 3 = ± 2" : <span className="red-wave">x − 3 = 2</span>}</p>
            <p>{solved ? "x = 5, x = 1" : "x = 5"}</p>
          </div>
        </div>

        <div className="sheet sheet-row min-h-44 border-t bg-background">
          <span />
          <div className="flex flex-col items-start gap-3 py-4 pr-4 pl-4">
            {solved ? null : <p className="font-heading text-xl font-semibold text-redpen">{t("demoMark")}</p>}
            <div aria-live="polite" className="flex flex-col gap-1.5 empty:hidden">
              {hints.slice(solved ? 2 : 0, step).map((hint) => (
                <p key={hint} className={solved ? "font-heading text-xl font-semibold text-correct" : undefined}>
                  {hint}
                </p>
              ))}
            </div>
            <Button variant="outline" size="sm" onClick={() => setStep(solved ? 0 : step + 1)}>
              {solved ? t("demoReset") : t("demoMore")}
            </Button>
          </div>
        </div>
      </div>
    </section>
  );
}

function Squared() {
  return <sup className="top-[-0.55em] text-[0.6em]">2</sup>;
}
