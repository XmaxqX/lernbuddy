import { navigate } from "../navigation";
import { session } from "./session";

/** The app's own API routes, called in this tab instead of over the network. */
type Handler = (request: Request, context: { params: Promise<Record<string, string>> }) => Promise<Response>;
type RouteModule = Partial<Record<"GET" | "POST", unknown>>;

const ROUTES: [pattern: RegExp, names: string[], load: () => Promise<RouteModule>][] = [
  [/^\/api\/chat$/, [], () => import("@/app/api/chat/route")],
  [/^\/api\/chat\/attachments$/, [], () => import("@/app/api/chat/attachments/route")],
  [/^\/api\/chat\/([^/]+)$/, ["threadId"], () => import("@/app/api/chat/[threadId]/route")],
  [/^\/api\/chat\/([^/]+)\/close$/, ["threadId"], () => import("@/app/api/chat/[threadId]/close/route")],
  [/^\/api\/documents$/, [], () => import("@/app/api/documents/route")],
  [/^\/api\/documents\/([^/]+)\/file$/, ["id"], () => import("@/app/api/documents/[id]/file/route")],
  [/^\/api\/documents\/([^/]+)\/retry$/, ["id"], () => import("@/app/api/documents/[id]/retry/route")],
  [/^\/api\/voice\/session$/, [], () => import("@/app/api/voice/session/route")],
  [/^\/api\/voice\/([^/]+)\/beat$/, ["id"], () => import("@/app/api/voice/[id]/beat/route")],
  [/^\/api\/voice\/([^/]+)\/end$/, ["id"], () => import("@/app/api/voice/[id]/end/route")],
  [/^\/api\/voice\/([^/]+)\/mode$/, ["id"], () => import("@/app/api/voice/[id]/mode/route")],
  [/^\/api\/voice\/([^/]+)\/reconnect$/, ["id"], () => import("@/app/api/voice/[id]/reconnect/route")],
  [/^\/api\/account\/export$/, [], () => import("@/app/api/account/export/route")],
];

export function loadRoutes() {
  for (const [, , load] of ROUTES) void load();
}

async function answer(path: string, init: RequestInit = {}): Promise<Response> {
  const url = new URL(path, "https://demo.invalid");
  const method = (init.method ?? "GET") as "GET" | "POST";
  if (url.pathname === "/api/chat" && session.tutor === null) await visitorDecides();
  for (const [pattern, names, load] of ROUTES) {
    const match = pattern.exec(url.pathname);
    if (!match) continue;
    const handler = (await load())[method] as Handler | undefined;
    if (!handler) break;
    const params = Object.fromEntries(names.map((name, index) => [name, match[index + 1]]));
    return handler(new Request(url, init), { params: Promise.resolve(params) });
  }
  return Response.json({ error: "notFound" }, { status: 404 });
}

/** With the first message, the demo menu asks whether a real AI may answer. */
const visitorDecides = () => new Promise<void>((resolve) => dispatchEvent(new CustomEvent("demo:choose-tutor", { detail: resolve })));

const network = window.fetch.bind(window);
window.fetch = async (input, init) => {
  const address = input instanceof Request ? input.url : String(input);
  if (address.startsWith("/api/")) return answer(address, init);
  // Which sign-in methods Supabase has switched on. Admins only count while it confirms addresses.
  if (address.endsWith("/auth/v1/settings")) return Response.json({ external: { google: false }, mailer_autoconfirm: !session.admin });
  return network(input, init);
};

navigator.sendBeacon = (url) => {
  void answer(String(url), { method: "POST" });
  return true;
};

/** Links and forms that would normally go to the server. */
document.addEventListener("click", (event) => {
  const link = event.target instanceof Element ? event.target.closest("a") : null;
  const href = link?.getAttribute("href");
  if (!link || !href || event.defaultPrevented) return;
  if (href.startsWith("/api/")) {
    event.preventDefault();
    void openFile(href);
  } else if (href.startsWith("#") && !href.startsWith("#/")) {
    // A place on this page. The address keeps the page itself.
    event.preventDefault();
    const target = document.getElementById(href.slice(1));
    target?.scrollIntoView({ block: "center" });
    target?.focus({ preventScroll: true });
  }
});

/** Why a file didn't open. The demo menu tells the visitor. */
export interface FileProblem {
  reason: "missing" | "blocked";
  address?: string;
}
const report = (detail: FileProblem) => dispatchEvent(new CustomEvent("demo:file", { detail }));

async function openFile(path: string) {
  const response = await answer(path);
  const stored = response.headers.get("location");
  if (!stored && !response.ok) report({ reason: "missing" });
  else if (stored) {
    // Safari only allows a new tab right after the tap, and reading the file took a moment.
    if (!window.open(stored, "_blank")) report({ reason: "blocked", address: stored });
  } else {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(await response.blob());
    link.download = /filename="([^"]+)"/.exec(response.headers.get("content-disposition") ?? "")?.[1] ?? "lernbuddy.zip";
    link.click();
  }
}

document.addEventListener("submit", (event) => {
  const form = event.target as HTMLFormElement;
  if (event.defaultPrevented) return;
  event.preventDefault();
  if (form.getAttribute("action") === "/auth/signout") {
    session.signedIn = false;
    navigate("/");
  } else {
    const fields = [...new FormData(form)].map(([name, value]) => [name, String(value)]);
    navigate(`${location.hash.slice(1).split("?")[0]}?${new URLSearchParams(fields)}`);
  }
});

declare global {
  var demoNavigate: (href: string) => void;
}
globalThis.demoNavigate = (href) => {
  session.signedIn = false;
  navigate(href);
};
