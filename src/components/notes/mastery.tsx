import { useTranslations } from "next-intl";

import { cn } from "@/lib/utils";

interface MasteryBarProps {
  score: number;
  /** Where the student was before this session. */
  before?: number | null;
  className?: string;
}

/** Mastery from 0 to 100. The hatched part is what this session added. */
export function MasteryBar({ score, before = null, className }: MasteryBarProps) {
  const t = useTranslations("notes");
  const solid = before === null ? score : Math.min(before, score);
  return (
    <div role="img" aria-label={t("score", { score: String(score) })} className={cn("flex h-2.5 overflow-hidden rounded-[3px] bg-secondary", className)}>
      <span className={cn("h-full", score >= 80 ? "bg-correct" : "bg-primary")} style={{ width: `${solid}%` }} />
      {score > solid ? (
        <span
          className="h-full bg-correct"
          style={{ width: `${score - solid}%`, backgroundImage: "repeating-linear-gradient(115deg, transparent 0 3px, rgb(255 255 255 / 0.55) 3px 5px)" }}
        />
      ) : null}
    </div>
  );
}
