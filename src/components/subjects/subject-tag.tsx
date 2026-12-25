import { coverClass, type Subject } from "@/lib/subjects";
import { cn } from "@/lib/utils";

/** Subject name with the spine of its exercise book in front. */
export function SubjectTag({ subject, className }: { subject: Pick<Subject, "name" | "color">; className?: string }) {
  return (
    <span className={cn("inline-flex min-w-0 items-center gap-2", className)}>
      <span aria-hidden className={cn("h-4 w-1.5 shrink-0 rounded-[2px]", coverClass(subject.color))} />
      <span className="truncate">{subject.name}</span>
    </span>
  );
}
