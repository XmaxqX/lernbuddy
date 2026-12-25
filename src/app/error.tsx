"use client";

import { ErrorMessage, type ErrorPageProps } from "@/components/shell/error-message";

export default function ErrorPage(props: ErrorPageProps) {
  return (
    <main className="flex flex-1 flex-col">
      <ErrorMessage {...props} />
    </main>
  );
}
