import { NextIntlClientProvider } from "next-intl";
import { cloneElement, type ComponentType, isValidElement, type ReactNode, startTransition, useEffect, useState } from "react";

import { ErrorMessage } from "@/components/shell/error-message";
import { Toaster } from "@/components/shell/toaster";

import { DemoMenu } from "./demo-menu";
import { currentUrl, NotFound, onRender, Redirect, refresh, setUrl } from "./navigation";
import { loadRoutes } from "./server/api";
import { rowsOf } from "./server/db";
import { fillWithSamples } from "./server/samples";
import { intl, session } from "./server/session";

/**
 * Runs the real pages of src/app in the browser. They are async functions that
 * load their data and return elements; here that happens in this tab instead
 * of on a server.
 */
type Params = Record<string, string>;
interface PageProps {
  params: Promise<Params>;
  searchParams: Promise<Params>;
}
interface PageModule {
  default: (props: PageProps) => ReactNode | Promise<ReactNode>;
  generateMetadata?: (props: PageProps) => Promise<{ title?: unknown }>;
}
type Layout = (props: { children: ReactNode }) => ReactNode | Promise<ReactNode>;

interface Route {
  path: RegExp;
  names?: string[];
  page: () => Promise<unknown>;
  layouts?: (() => Promise<{ default: unknown }>)[];
}

const app = () => import("@/app/(app)/layout");
const inTabs = [app, () => import("@/app/(app)/(tabs)/layout")];
const inFocus = [app, () => import("@/app/(app)/(focus)/layout")];
const legal = [() => import("@/app/(legal)/layout")];

const ROUTES: Route[] = [
  { path: /^\/$/, page: () => import("@/app/page") },
  { path: /^\/login$/, page: () => import("@/app/login/page") },
  { path: /^\/impressum$/, page: () => import("@/app/(legal)/impressum/page"), layouts: legal },
  { path: /^\/datenschutz$/, page: () => import("@/app/(legal)/datenschutz/page"), layouts: legal },
  { path: /^\/agb$/, page: () => import("@/app/(legal)/agb/page"), layouts: legal },
  { path: /^\/welcome$/, page: () => import("@/app/welcome/page") },
  { path: /^\/home$/, page: () => import("@/app/(app)/(tabs)/home/page"), layouts: inTabs },
  { path: /^\/chat$/, page: () => import("@/app/(app)/(tabs)/chat/page"), layouts: inTabs },
  { path: /^\/chat\/([^/]+)$/, names: ["threadId"], page: () => import("@/app/(app)/(focus)/chat/[threadId]/page"), layouts: inFocus },
  { path: /^\/call$/, page: () => import("@/app/(app)/(tabs)/call/page"), layouts: inTabs },
  { path: /^\/call\/([^/]+)$/, names: ["sessionId"], page: () => import("@/app/(app)/(call)/call/[sessionId]/page"), layouts: [app] },
  { path: /^\/library$/, page: () => import("@/app/(app)/(tabs)/library/page"), layouts: inTabs },
  { path: /^\/notes$/, page: () => import("@/app/(app)/(tabs)/notes/page"), layouts: inTabs },
  { path: /^\/notes\/cards$/, page: () => import("@/app/(app)/(tabs)/notes/cards/page"), layouts: inTabs },
  { path: /^\/notes\/([^/]+)$/, names: ["subject"], page: () => import("@/app/(app)/(tabs)/notes/[subject]/page"), layouts: inTabs },
  { path: /^\/plan$/, page: () => import("@/app/(app)/(tabs)/plan/page"), layouts: inTabs },
  { path: /^\/sessions\/([^/]+)$/, names: ["id"], page: () => import("@/app/(app)/(tabs)/sessions/[id]/page"), layouts: inTabs },
  { path: /^\/credits$/, page: () => import("@/app/(app)/(tabs)/credits/page"), layouts: inTabs },
  { path: /^\/settings$/, page: () => import("@/app/(app)/(tabs)/settings/page"), layouts: inTabs },
  { path: /^\/admin$/, page: () => import("@/app/(app)/(tabs)/admin/page"), layouts: inTabs },
];

/** Once the first page is there, the rest loads in the background. An open tab then outlives an update of the website. */
export function loadEverything() {
  for (const { page } of ROUTES) void page();
  loadRoutes();
}

const PUBLIC = /^\/($|login$|impressum$|datenschutz$|agb$)/;
const pathOf = (url: string) => url.split("?")[0];
// After a reload, or with a link to a page inside the app, the sample student is signed in right away.
session.signedIn = !PUBLIC.test(pathOf(currentUrl()));

async function build(url: string): Promise<{ element: ReactNode; title?: string }> {
  const [path, query = ""] = url.split("?");
  if (path === "/login" && session.skipLogin) {
    if (rowsOf("profiles").length === 0) await fillWithSamples(); // the account was deleted
    session.signedIn = true;
  }
  // The same two rules as in src/lib/supabase/session.ts.
  if (!session.signedIn && !PUBLIC.test(path)) throw new Redirect("/");
  if (session.signedIn && (path === "/" || path === "/login")) throw new Redirect("/home");

  const route = ROUTES.find((candidate) => candidate.path.test(path));
  if (!route) throw new NotFound();
  const values = route.path.exec(path)?.slice(1) ?? [];
  const props: PageProps = {
    params: Promise.resolve(Object.fromEntries((route.names ?? []).map((name, index) => [name, values[index]]))),
    searchParams: Promise.resolve(Object.fromEntries(new URLSearchParams(query))),
  };

  const [page, ...layouts] = await Promise.all([route.page() as Promise<PageModule>, ...(route.layouts ?? []).map((load) => load())]);
  const Page = page.default as ComponentType<PageProps>;
  let element = await settle(<Page {...props} />);
  for (const layout of layouts.reverse()) {
    const Around = layout.default as Layout as ComponentType<{ children: ReactNode }>;
    element = await settle(<Around>{element}</Around>);
  }
  const title = (await page.generateMetadata?.(props))?.title;
  return { element, title: typeof title === "string" ? title : undefined };
}

/** Calls the async components in a tree, so that React only gets to see ordinary ones. */
async function settle(node: ReactNode): Promise<ReactNode> {
  if (Array.isArray(node)) return Promise.all(node.map(settle));
  if (!isValidElement<Record<string, unknown>>(node)) return node;
  if (typeof node.type === "function" && Object.prototype.toString.call(node.type) === "[object AsyncFunction]") {
    return settle(await (node.type as (props: object) => Promise<ReactNode>)(node.props));
  }
  const changed: Record<string, unknown> = {};
  for (const [name, value] of Object.entries(node.props)) {
    if (isValidElement(value) || Array.isArray(value)) changed[name] = await settle(value as ReactNode);
  }
  return Object.keys(changed).length > 0 ? cloneElement(node, changed) : node;
}

interface View {
  element: ReactNode;
  intl: ReturnType<typeof intl>;
}

async function show(): Promise<View> {
  for (let hops = 0; hops < 6; hops += 1) {
    try {
      const { element, title } = await build(currentUrl());
      document.title = title ? `${title} – Lernbuddy` : "Lernbuddy Demo";
      return { element, intl: intl() };
    } catch (error) {
      if (error instanceof Redirect) setUrl(error.href);
      else if (error instanceof NotFound) setUrl(session.signedIn ? "/home" : "/");
      else {
        console.error(error);
        return { element: <ErrorMessage error={error} retry={refresh} />, intl: intl() };
      }
    }
  }
  throw new Error("Too many redirects");
}

export function Router() {
  const [view, setView] = useState<View | null>(null);

  useEffect(() => {
    let latest = 0;
    const render = async (scroll: boolean) => {
      const turn = (latest += 1);
      const next = await show();
      if (turn !== latest) return; // the student is already somewhere else
      document.documentElement.lang = next.intl.locale;
      startTransition(() => setView(next));
      if (scroll) window.scrollTo(0, 0);
    };
    onRender((scroll) => void render(scroll));
    void render(false);
  }, []);

  if (!view) return null;
  return (
    <NextIntlClientProvider {...view.intl}>
      {view.element}
      <Toaster />
      <DemoMenu />
    </NextIntlClientProvider>
  );
}
