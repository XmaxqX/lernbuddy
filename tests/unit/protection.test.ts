import { describe, expect, it, vi } from "vitest";

import { matchesType } from "@/lib/documents/sniff";
import { FILE_TYPES } from "@/lib/documents/types";
import { clientAddress } from "@/lib/rate-limit";
import { contentSecurityPolicy } from "@/lib/security-headers";

describe("the address of a visitor", () => {
  const from = (headers: Record<string, string>) => clientAddress(new Headers(headers));

  it("comes from the host, not from the visitor", () => {
    expect(from({ "x-real-ip": "203.0.113.7", "x-forwarded-for": "1.2.3.4" })).toBe("203.0.113.7");
    expect(from({ "x-forwarded-for": "203.0.113.7, 10.0.0.1" })).toBe("203.0.113.7");
    expect(from({})).toBeNull();
  });

  it("counts one IPv6 connection once, whatever address it picks", () => {
    const home = from({ "x-real-ip": "2001:0db8:1:2:aaaa::1" });
    expect(home).toBe("2001:db8:1:2");
    expect(from({ "x-real-ip": "2001:db8:1:2:ffff:ffff:ffff:ffff" })).toBe(home);
    expect(from({ "x-real-ip": "2001:db8:1:3::1" })).not.toBe(home);
    expect(from({ "x-real-ip": "2001:db8::1" })).toBe("2001:db8:0:0");
    expect(from({ "x-real-ip": "::ffff:203.0.113.7" })).toBe("::ffff:203.0.113.7");
  });
});

describe("the security policy", () => {
  const policy = (voiceProvider = "gemini-live") => contentSecurityPolicy("abc", { voiceProvider, development: false });

  it("runs no script without the nonce of this answer", () => {
    const scripts = policy().split("; ").find((rule) => rule.startsWith("script-src"));
    expect(scripts).toContain("'nonce-abc'");
    expect(scripts).not.toMatch(/unsafe-(inline|eval)/);
  });

  it("only lets the page talk to the voice provider that is in use", () => {
    expect(policy()).toContain("wss://generativelanguage.googleapis.com");
    expect(policy()).not.toContain("elevenlabs");
    expect(policy("elevenlabs")).toContain("wss://*.elevenlabs.io");
    expect(policy("mock")).not.toMatch(/wss:/);
  });

  it("can't be framed, and frames nobody unless the bot check needs it", () => {
    expect(policy()).toContain("frame-ancestors 'none'");
    expect(policy()).toContain("frame-src 'none'");
  });
});

describe("file types", () => {
  const bytes = (text: string) => new TextEncoder().encode(text);

  it("are decided by the content, not by the name", () => {
    expect(matchesType(bytes("%PDF-1.7\n"), FILE_TYPES.pdf)).toBe(true);
    for (const fake of ["<html><script>", "MZ\x90\x00\x03", "#!/bin/sh\n", "PK\x03\x04"]) expect(matchesType(bytes(fake), FILE_TYPES.pdf)).toBe(false);
    expect(matchesType(bytes("%PDF-1.7\n"), FILE_TYPES.docx)).toBe(false);
    expect(matchesType(bytes("GIF89a\x00\x00"), FILE_TYPES.png)).toBe(false);
    expect(matchesType(new Uint8Array(), FILE_TYPES.txt)).toBe(false);
  });
});

it("Turnstile stays out of the way without keys", async () => {
  vi.stubEnv("TURNSTILE_SECRET_KEY", "");
  const { turnstileEnabled } = await import("@/lib/turnstile");
  expect(turnstileEnabled()).toBe(false);
});
