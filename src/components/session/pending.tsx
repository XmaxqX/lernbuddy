"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";

import { retryNotes } from "@/app/actions/notes";
import { Button } from "@/components/ui/button";

const EVERY_MS = 2500;
const SLOWER_AFTER = 40;

/** Looks every few seconds whether the notes are there. */
export function PendingNotes() {
  const t = useTranslations("session");
  const router = useRouter();
  const [round, setRound] = useState(0);
  useEffect(() => {
    const timer = setTimeout(
      () => {
        router.refresh();
        setRound(round + 1);
      },
      round < SLOWER_AFTER ? EVERY_MS : EVERY_MS * 8,
    );
    return () => clearTimeout(timer);
  }, [round, router]);

  return (
    <div role="status">
      <h1 className="text-3xl leading-tight font-bold tracking-tight md:text-4xl">{t("writingTitle")}</h1>
      <svg aria-hidden viewBox="0 0 320 60" className="mt-6 h-15 w-80 max-w-full text-redpen">
        {/* The tutor's pen, writing. */}
        <path
          d="M4 44 c10 0 18 -8 18 -20 c0 -10 -10 -10 -10 2 c0 14 14 18 26 18 c10 0 18 -8 18 -20 c0 -10 -10 -10 -10 2 c0 14 14 18 26 18 c10 0 18 -8 18 -20 c0 -10 -10 -10 -10 2 c0 14 14 18 26 18 c10 0 18 -8 18 -20 c0 -10 -10 -10 -10 2 c0 14 14 18 26 18 c10 0 18 -8 18 -20 c0 -10 -10 -10 -10 2 c0 14 14 18 40 18 h60"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          pathLength="1"
          strokeDasharray="1"
          className="animate-[write_3s_ease-in-out_infinite]"
        />
      </svg>
      <p className="mt-4 max-w-md leading-relaxed">{t("writingBody")}</p>
    </div>
  );
}

export function RetryNotes({ summaryId }: { summaryId: string }) {
  const t = useTranslations("session");
  const errors = useTranslations("errors");
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <Button
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const result = await retryNotes(summaryId).catch(() => ({ ok: false }));
          if (result.ok) router.refresh();
          else toast.error(errors("unknown"));
        })
      }
    >
      {t("tryAgain")}
    </Button>
  );
}
