import { useTranslations } from "next-intl";

import { cn } from "@/lib/utils";

const WIDTHS = ["w-3/5", "w-4/5", "w-2/5", "w-2/3"];

/** An empty exercise-book page until the real one arrives. */
export function PageLoading() {
  const t = useTranslations("common");
  return (
    <div role="status" className="appear-late mx-auto w-full max-w-3xl px-4 pt-6 pb-10 md:px-8 md:pt-10">
      <span className="sr-only">{t("loading")}</span>
      <Line className="h-9 w-1/2" />
      <Line className="mt-4 h-4 w-4/5 max-w-md" />
      <div aria-hidden className="sheet -mx-4 mt-9 border-y md:mx-0">
        {WIDTHS.map((width) => (
          <div key={width} className="sheet-row h-18 items-center border-b last:border-b-0">
            <span />
            <div className="pr-4 pl-3.5 md:pl-5">
              <Line className={cn("h-4", width)} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function Line({ className }: { className: string }) {
  return <div aria-hidden className={cn("animate-pulse rounded-sm bg-secondary motion-reduce:animate-none", className)} />;
}
