import type { ComponentProps, ReactNode } from "react";

import { cn } from "@/lib/utils";

interface PageProps {
  title: ReactNode;
  intro?: ReactNode;
  /** Buttons next to the title. */
  actions?: ReactNode;
  children?: ReactNode;
  className?: string;
}

export function Page({ title, intro, actions, children, className }: PageProps) {
  return (
    <div className={cn("mx-auto w-full max-w-3xl px-4 pt-6 pb-10 md:px-8 md:pt-10", className)}>
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
        <div className="min-w-0">
          <h1 className="text-3xl leading-tight font-bold tracking-tight md:text-4xl">{title}</h1>
          {intro ? <p className="mt-2 max-w-xl leading-relaxed text-muted-foreground">{intro}</p> : null}
        </div>
        {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
      </div>
      {children}
    </div>
  );
}

export function Section({ title, action, children, className }: { title: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn("mt-9", className)}>
      <div className="mb-2 flex min-h-11 items-center justify-between gap-4">
        <h2 className="text-xl font-semibold">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

/** A page of the exercise book: what the row says on the right, the marks in the margin. */
export function MarginList({ className, ...props }: ComponentProps<"ul">) {
  return <ul className={cn("sheet -mx-4 border-y md:mx-0", className)} {...props} />;
}

export function MarginRow({ margin, children, className, ...props }: ComponentProps<"li"> & { margin?: ReactNode }) {
  return (
    <li className={cn("sheet-row min-h-14 border-b last:border-b-0", className)} {...props}>
      <div className="min-w-0 py-3 pr-2.5 pl-2 text-right text-sm leading-6 text-muted-foreground md:pr-4">{margin}</div>
      <div className="min-w-0 py-3 pr-4 pl-3.5 md:pl-5">{children}</div>
    </li>
  );
}

/** Empty pages are an invitation, so they come with the next thing to do. */
export function EmptyPage({ title, children, action }: { title: ReactNode; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="paper-grid -mx-4 mt-6 border-y px-4 py-10 md:mx-0 md:rounded-lg md:border md:px-8">
      <div className="max-w-md bg-background/85">
        <p className="font-heading text-xl font-semibold">{title}</p>
        {children ? <p className="mt-1.5 leading-relaxed text-muted-foreground">{children}</p> : null}
        {action ? <div className="mt-5 flex flex-wrap gap-2">{action}</div> : null}
      </div>
    </div>
  );
}
