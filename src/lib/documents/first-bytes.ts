import "server-only";

import { createAdminClient } from "../supabase/admin";

const ENOUGH = 4096;

/** The beginning of an uploaded file, without loading all of it. */
export async function firstBytes(path: string): Promise<Uint8Array> {
  const { data, error } = await createAdminClient().storage.from("uploads").createSignedUrl(path, 60);
  if (error) throw new Error(error.message);
  const response = await fetch(data.signedUrl, { headers: { Range: `bytes=0-${ENOUGH - 1}` }, cache: "no-store", signal: AbortSignal.timeout(15_000) });
  if (!response.ok || !response.body) throw new Error(`storage answered ${response.status}`);
  // Not every storage honours the range, so stop reading as soon as there is enough.
  const reader = response.body.getReader();
  const bytes = new Uint8Array(ENOUGH);
  let filled = 0;
  while (filled < ENOUGH) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes.set(value.subarray(0, ENOUGH - filled), filled);
    filled += Math.min(value.length, ENOUGH - filled);
  }
  await reader.cancel().catch(() => {});
  return bytes.subarray(0, filled);
}
