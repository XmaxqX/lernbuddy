"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { reviewCard } from "@/app/actions/notes";
import { Markdown } from "@/components/chat/markdown";
import { Button } from "@/components/ui/button";
import type { CardView } from "@/lib/data/notes";
import { cn } from "@/lib/utils";

/** A stack of index cards. Turn one over, say honestly whether you knew it, next one. */
export function CardReview({ cards }: { cards: CardView[] }) {
  const t = useTranslations("notes");
  const errors = useTranslations("errors");
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [known, setKnown] = useState(0);
  const flipButton = useRef<HTMLButtonElement>(null);
  const card = cards[index];

  function answer(knewIt: boolean) {
    if (!card) return;
    void reviewCard(card.id, knewIt)
      .catch(() => ({ ok: false }))
      .then((result) => {
        if (!result.ok) toast.error(errors("network"));
      });
    if (knewIt) setKnown(known + 1);
    setFlipped(false);
    setIndex(index + 1);
  }

  // Space turns the card, 1 and 2 answer.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!card || event.target instanceof HTMLButtonElement || event.target instanceof HTMLAnchorElement) return;
      if (event.key === " ") {
        event.preventDefault();
        setFlipped((value) => !value);
      } else if (flipped && (event.key === "1" || event.key === "2")) answer(event.key === "2");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // The next card starts with "turn over", also for the keyboard.
  useEffect(() => {
    if (index > 0) flipButton.current?.focus({ preventScroll: true });
  }, [index]);

  if (!card) {
    return (
      <div role="status" className="mt-8">
        <p className="font-heading text-2xl font-semibold">{t("doneTitle")}</p>
        <p className="mt-2 max-w-md leading-relaxed">{t("doneBody", { known: String(known), total: String(cards.length) })}</p>
        <div className="mt-5 flex flex-wrap gap-2">
          <Button asChild>
            <Link href="/home">{t("toHome")}</Link>
          </Button>
          <Button asChild variant="outline">
            <Link href="/notes">{t("toNotes")}</Link>
          </Button>
        </div>
      </div>
    );
  }

  const left = cards.length - index;
  return (
    <div className="mt-5 max-w-xl">
      <p className="flex justify-between text-muted-foreground">
        <span className="min-w-0 truncate">{card.topic}</span>
        <span className="shrink-0 tabular-nums">{t("reviewProgress", { done: String(index + 1), total: String(cards.length) })}</span>
      </p>

      <div className="relative mt-3 mb-6 [perspective:1400px]">
        {left > 2 ? <span aria-hidden className="absolute inset-x-4 -bottom-3 h-10 rounded-lg border bg-background" /> : null}
        {left > 1 ? <span aria-hidden className="absolute inset-x-2 -bottom-1.5 h-10 rounded-lg border bg-background" /> : null}
        <div
          key={card.id}
          className={cn(
            "relative grid transition-transform duration-300 [transform-style:preserve-3d]",
            flipped && "[transform:rotateY(180deg)]",
          )}
        >
          <Face label={t("front")} text={card.question} hidden={flipped} />
          <Face label={t("back")} text={card.answer} hidden={!flipped} back />
        </div>
      </div>

      {flipped ? (
        <div className="grid grid-cols-2 gap-3">
          <Button size="lg" variant="outline" className="px-2" onClick={() => answer(false)}>
            {t("didntKnow")}
          </Button>
          <Button size="lg" className="bg-correct px-2 hover:bg-[#17603c]" autoFocus onClick={() => answer(true)}>
            {t("knew")}
          </Button>
        </div>
      ) : (
        <Button ref={flipButton} size="lg" className="w-full" onClick={() => setFlipped(true)}>
          {t("flip")}
        </Button>
      )}
    </div>
  );
}

function Face({ label, text, hidden, back }: { label: string; text: string; hidden: boolean; back?: boolean }) {
  return (
    <div
      role="group"
      aria-label={label}
      aria-hidden={hidden}
      className={cn("index-card flex min-h-72 flex-col rounded-lg border [grid-area:1/1] [backface-visibility:hidden]", back && "[transform:rotateY(180deg)]")}
    >
      <p className="flex h-12 shrink-0 items-end px-5 pb-1.5 text-sm text-muted-foreground">{label}</p>
      <div className="flex flex-1 items-center px-5 py-5">
        <Markdown text={text} className="w-full text-xl leading-8" />
      </div>
    </div>
  );
}
