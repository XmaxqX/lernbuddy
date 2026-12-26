"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef } from "react";

import { cn } from "@/lib/utils";
import type { CallTurn } from "@/lib/voice/types";

/** Live captions on squared paper. Not announced to screen readers: they would talk over the tutor. */
export function Transcript({ turns }: { turns: CallTurn[] }) {
  const t = useTranslations("call");
  const box = useRef<HTMLDivElement>(null);
  const pinned = useRef(true);

  // Follows the conversation, unless the student scrolled up to read something again.
  useEffect(() => {
    if (pinned.current && box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [turns]);

  return (
    <div
      ref={box}
      tabIndex={0}
      aria-label={t("transcript")}
      role="region"
      className="paper-grid flex-1 overflow-y-auto overscroll-contain"
      onScroll={({ currentTarget: { scrollHeight, clientHeight, scrollTop } }) => {
        pinned.current = scrollHeight - clientHeight - scrollTop < 80;
      }}
    >
      <div className="sheet mx-auto flex min-h-full w-full max-w-3xl flex-col justify-end md:border-x">
        <TurnList turns={turns} />
      </div>
    </div>
  );
}

export function TurnList({ turns, className }: { turns: CallTurn[]; className?: string }) {
  const t = useTranslations("call");
  return (
    <ol className={cn("flex flex-col gap-4 py-5", className)}>
      {turns.filter((turn) => turn.text).map((turn) => (
        <li key={turn.seq} className="sheet-row">
          <span className={cn("pr-3 text-right text-sm leading-7", turn.role === "student" ? "text-primary" : "text-transparent select-none")}>
            {turn.role === "student" ? t("you") : <span className="sr-only">{t("tutor")}</span>}
          </span>
          <p className={cn("pr-4 pl-3.5 text-[1.0625rem] leading-7 wrap-anywhere", turn.role === "student" && "text-primary")}>{turn.text}</p>
        </li>
      ))}
    </ol>
  );
}
