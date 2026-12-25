/**
 * The address of the app lives behind the # ("#/notes/cards"), because static
 * hosting only knows a single page.
 */
interface NavigateOptions {
  replace?: boolean;
  scroll?: boolean;
}

export class Redirect extends Error {
  constructor(readonly href: string) {
    super(`redirect to ${href}`);
  }
}
export class NotFound extends Error {}

type Listener = () => void;
const listeners = new Set<Listener>();
let renderPage: (scroll: boolean) => void = () => undefined;

const read = () => (location.hash.startsWith("#/") ? location.hash.slice(1) : "/");
let url = read();

export const currentUrl = () => url;
export const hrefFor = (href: string) => (href.startsWith("/") && !href.startsWith("/api/") ? `#${href}` : href);

export function subscribe(listener: Listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The router says how a page gets on the screen. */
export function onRender(render: (scroll: boolean) => void) {
  renderPage = render;
}

/** Changes the address without rendering, for redirects. */
export function setUrl(href: string, replace = true) {
  try {
    history[replace ? "replaceState" : "pushState"](null, "", `#${href}`);
  } catch {
    // Some embedded views don't allow it. The demo then works without a back button.
  }
  url = href;
  for (const listener of listeners) listener();
}

export function navigate(href: string, { replace = false, scroll = true }: NavigateOptions = {}) {
  setUrl(href.startsWith("/") ? href : `/${href}`, replace);
  renderPage(scroll);
}

export const refresh = () => renderPage(false);

let waiting = false;
export function refreshSoon() {
  if (waiting) return;
  waiting = true;
  setTimeout(() => {
    waiting = false;
    refresh();
  });
}

export const goBack = () => history.back();

function onAddressChange() {
  if (location.hash && !location.hash.startsWith("#/")) return; // a place on the page
  const next = read();
  if (next === url) return;
  url = next;
  for (const listener of listeners) listener();
  renderPage(true);
}
addEventListener("popstate", onAddressChange);
addEventListener("hashchange", onAddressChange);
