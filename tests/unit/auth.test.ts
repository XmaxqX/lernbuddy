import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

// Everything here is about who may give away credits.
const settings = (body: object, ok = true) => {
  const fetch = vi.fn(async () => new Response(JSON.stringify(body), { status: ok ? 200 : 503 }));
  vi.stubGlobal("fetch", fetch);
  return fetch;
};
const boss = { id: "1", email: "Boss@Example.org" };

let isAdmin: typeof import("@/lib/auth").isAdmin;
beforeAll(async () => {
  vi.stubEnv("ADMIN_EMAILS", " boss@example.org, second@example.org");
  ({ isAdmin } = await import("@/lib/auth"));
});
afterEach(() => vi.unstubAllGlobals());

describe("admin rights", () => {
  it("belong to the addresses in ADMIN_EMAILS", async () => {
    settings({ mailer_autoconfirm: false });
    expect(await isAdmin(boss)).toBe(true);
  });

  it("are refused while Supabase accepts addresses nobody has confirmed", async () => {
    settings({ mailer_autoconfirm: true });
    expect(await isAdmin(boss)).toBe(false);
    settings({});
    expect(await isAdmin(boss)).toBe(false);
  });

  it("are refused if that can't be checked", async () => {
    settings({ mailer_autoconfirm: false }, false);
    expect(await isAdmin(boss)).toBe(false);
  });

  it("cost everyone else nothing, not even a request", async () => {
    const fetch = settings({ mailer_autoconfirm: false });
    for (const user of [null, { id: "2", email: null }, { id: "3", email: "student@example.org" }, { id: "4", email: "boss@example.org.evil.example" }]) {
      expect(await isAdmin(user)).toBe(false);
    }
    expect(fetch).not.toHaveBeenCalled();
  });
});
