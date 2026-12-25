import "server-only";

import { createHash, timingSafeEqual } from "node:crypto";

/** Compares secrets without leaking how much of them was right. */
export function sameSecret(given: string | null | undefined, expected: string | null | undefined): boolean {
  if (!given || !expected) return false;
  const digest = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(digest(given), digest(expected));
}
