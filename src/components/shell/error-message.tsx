"use client";

import { useTranslations } from "next-intl";
import { useEffect } from "react";

import { Button } from "@/components/ui/button";

export interface ErrorPageProps {
  error: unknown;
  /** Loads the page's data again, not just its last state. */
  retry: () => void;
}

export function ErrorMessage({ error, retry }: ErrorPageProps) {
  const t = useTranslations("errors");
  const common = useTranslations("common");
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <div role="alert" className="mx-auto flex w-full max-w-md flex-1 flex-col items-start justify-center gap-3 px-4 py-16">
      <h1 className="text-3xl font-bold">{t("title")}</h1>
      <p className="leading-relaxed">{t("body")}</p>
      <Button className="mt-3" onClick={retry}>
        {common("retry")}
      </Button>
    </div>
  );
}
