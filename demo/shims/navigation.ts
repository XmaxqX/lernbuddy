import { useMemo, useSyncExternalStore } from "react";

import { currentUrl, goBack, navigate, NotFound, Redirect, refresh, subscribe } from "../navigation";

const usePath = () => useSyncExternalStore(subscribe, currentUrl);

export const usePathname = () => usePath().split("?")[0];

export function useSearchParams() {
  const url = usePath();
  return useMemo(() => new URLSearchParams(url.split("?")[1] ?? ""), [url]);
}

const router = {
  push: (href: string, options?: { scroll?: boolean }) => navigate(href, options),
  replace: (href: string, options?: { scroll?: boolean }) => navigate(href, { ...options, replace: true }),
  refresh,
  back: goBack,
  prefetch: () => undefined,
};
export const useRouter = () => router;

export function redirect(href: string): never {
  throw new Redirect(href);
}
export function notFound(): never {
  throw new NotFound();
}
