"use client";

import { useTranslations } from "next-intl";

import { cn } from "@/lib/utils";

interface CoverProps {
  lines: { label: string; value: string }[];
  className?: string;
}

/** The student's own exercise book. Its label fills in while they answer. */
export function Cover({ lines, className }: CoverProps) {
  const t = useTranslations("welcome");
  return (
    <div aria-hidden className={cn("relative overflow-hidden rounded-l-md rounded-r-2xl bg-primary py-6 pr-5 pl-10", className)}>
      <span className="absolute inset-y-0 left-0 w-5 border-r border-black/10 bg-black/20" />
      <div className="rounded-sm bg-background p-1.5">
        <dl className="border-[1.5px] border-primary px-3.5 pt-1 pb-3">
          {lines.map(({ label, value }) => (
            <div key={label} className="grid h-11 grid-cols-[4.25rem_minmax(0,1fr)] items-end border-b border-primary/30 pb-1">
              <dt className="text-sm text-muted-foreground">{label}</dt>
              <dd className="truncate font-hand text-[1.05rem] leading-8 text-primary">{value}</dd>
            </div>
          ))}
        </dl>
      </div>
      <span className="sr-only">{t("title")}</span>
    </div>
  );
}
