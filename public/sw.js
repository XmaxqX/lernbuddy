// Only serves an offline page. Never caches anything personal.
const CACHE = "lernbuddy-offline-v2";
const PAGE = "/offline";

async function store() {
  const cache = await caches.open(CACHE);
  const response = await fetch(new Request(PAGE, { cache: "reload" }));
  if (!response.ok) throw new Error(`offline page: ${response.status}`);
  const html = await response.clone().text();
  // With its styles, which a later release may no longer have.
  await cache.addAll([...new Set([...html.matchAll(/href="([^"]+\.css[^"]*)"/g)].map((match) => match[1]))]);
  await cache.put(PAGE, response);
}

self.addEventListener("install", (event) => {
  event.waitUntil(store().then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const fallback = request.mode === "navigate" ? PAGE : request.destination === "style" ? request : null;
  if (!fallback) return;
  event.respondWith(fetch(request).catch(async () => (await caches.match(fallback)) ?? Response.error()));
});
