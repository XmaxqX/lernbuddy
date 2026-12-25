/** Work after the response: here simply a moment later. */
export function after(work: (() => unknown) | Promise<unknown>) {
  if (typeof work === "function") setTimeout(() => void work(), 0);
}
export const NextResponse = {
  json: (data: unknown, init?: ResponseInit) => Response.json(data, init),
  // Response.redirect() refuses relative and blob: addresses.
  redirect: (url: string | URL, init?: ResponseInit | number) =>
    new Response(null, { status: typeof init === "number" ? init : (init?.status ?? 307), headers: { location: String(url) } }),
};
