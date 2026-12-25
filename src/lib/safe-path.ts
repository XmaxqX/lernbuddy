/** Only same-origin paths: blocks `//evil.example`, `/\evil.example` and absolute URLs. */
export function safeNextPath(value: string | null | undefined, fallback = "/home"): string {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.includes("\\")) return fallback;
  try {
    const url = new URL(value, "http://internal.invalid");
    if (url.host !== "internal.invalid") return fallback;
    return `${url.pathname}${url.search}`;
  } catch {
    return fallback;
  }
}
