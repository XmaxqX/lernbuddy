import Link from "next/link";
import { useTranslations } from "next-intl";

import type { SubjectOverview } from "@/lib/data/notes";
import { coverClass, type Subject } from "@/lib/subjects";
import { cn } from "@/lib/utils";

import { MasteryBar } from "./mastery";

interface ShelfProps {
  books: (SubjectOverview & { subject: Subject | null })[];
}

/** One exercise book per subject, in the colour of its cover. */
export function Shelf({ books }: ShelfProps) {
  const t = useTranslations("notes");
  return (
    <ul className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 md:gap-4">
      {books.map(({ subjectId, subject, topics, score }) => {
        const name = subject?.name ?? t("otherSubject");
        return (
          <li key={subjectId ?? "none"}>
            <Link
              href={`/notes/${subjectId ?? "none"}`}
              aria-label={t("openBook", { subject: name })}
              className={cn(
                "relative flex aspect-[4/5] flex-col justify-start overflow-hidden rounded-l-md rounded-r-xl pt-7 pr-3 pl-7 transition-transform hover:-translate-y-0.5",
                subject ? coverClass(subject.color) : "bg-cover-grey",
              )}
            >
              <span aria-hidden className="absolute inset-y-0 left-0 w-3.5 border-r border-black/10 bg-black/20" />
              <span className="rounded-sm bg-background p-1">
                <span className="flex flex-col border border-primary px-2.5 pt-1 pb-2.5">
                  <span className="truncate border-b border-primary/30 font-hand text-base leading-9 text-primary">{name}</span>
                  <span className="mt-1.5 text-sm">{t("topics", { count: topics })}</span>
                  {score !== null ? <MasteryBar score={score} className="mt-1.5 h-2" /> : null}
                </span>
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
