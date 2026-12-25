import { cn } from "@/lib/utils";

export type NoteType = "summary" | "mistake" | "takeaway" | "open_question";

const MARKS: Record<NoteType, string> = { summary: "", mistake: "f", takeaway: "!", open_question: "?" };

/** What a teacher would write in the margin: f for a mistake, ! for important, ? for unclear. */
export function MarginMark({ type, faded }: { type: NoteType; faded?: boolean }) {
  return (
    <span aria-hidden className={cn("font-heading text-xl leading-6 font-bold text-redpen", faded && "opacity-40")}>
      {MARKS[type]}
    </span>
  );
}
