"use client";

import { ErrorMessage, type ErrorPageProps } from "@/components/shell/error-message";

/** Inside the frame: on large screens the navigation stays. */
export default function ChatError(props: ErrorPageProps) {
  return <ErrorMessage {...props} />;
}
