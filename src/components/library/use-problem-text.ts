"use client";

import { useTranslations } from "next-intl";
import { useCallback } from "react";

const KNOWN = [
  "password",
  "corrupt",
  "no_text",
  "too_long",
  "wrong_type",
  "reading_failed",
  "missing_file",
  "too_big",
  "limit",
  "tooFast",
  "unauthorized",
  "upload",
] as const;

/** What went wrong with a file and what to do about it, for a code from the upload, the server or the reading job. */
export function useProblemText() {
  const t = useTranslations("library");
  return useCallback(
    (code: string | null | undefined, otherwise: "upload" | "reading_failed") => t(`error_${KNOWN.find((known) => known === code) ?? otherwise}`),
    [t],
  );
}
