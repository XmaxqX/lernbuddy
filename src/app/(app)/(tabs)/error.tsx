"use client";

import { ErrorMessage, type ErrorPageProps } from "@/components/shell/error-message";

/** Keeps the navigation around the message, so there is a way out. */
export default function TabsError(props: ErrorPageProps) {
  return <ErrorMessage {...props} />;
}
