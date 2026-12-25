import { cn } from "@/lib/utils";

/** The mark is a page corner with a margin line and one tick in it. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden className={cn("size-7", className)}>
      <rect width="32" height="32" rx="7" fill="var(--primary)" />
      <path d="M11.5 0v32" stroke="#fff" strokeOpacity=".55" strokeWidth="1.5" />
      <path d="M15.5 17.2l3.6 4.3 7-11" fill="none" stroke="var(--marker)" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2 font-heading text-xl font-semibold tracking-tight", className)}>
      <LogoMark />
      <span className="max-[340px]:sr-only">Lernbuddy</span>
    </span>
  );
}
