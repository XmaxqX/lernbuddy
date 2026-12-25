import { log } from "./lib/log";

/** Every error that escapes a page, action or route ends up in the same log format as everything else. */
export function onRequestError(
  error: unknown,
  request: { path: string; method: string },
  context: { routePath: string; routeType: string },
) {
  log.error("request.failed", {
    method: request.method,
    // The route, not the address: links can carry login tokens.
    route: context.routePath,
    kind: context.routeType,
    digest: typeof error === "object" && error !== null && "digest" in error ? error.digest : undefined,
    error,
  });
}
