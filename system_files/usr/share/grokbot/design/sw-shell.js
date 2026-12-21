// Shared app-shell cache. Each sw.js sets CACHE and SHELL (and optional MATCH_OPTS).
// OS API calls (/v1/) and launcher tokens (gbt) are never cached.
self.addEventListener("install", (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin || u.pathname.startsWith("/v1/")) return;
  if (u.searchParams.has("gbt")) return; // launcher token: let the server set the cookie
  const matchOpts = typeof MATCH_OPTS === "undefined" ? undefined : MATCH_OPTS;
  e.respondWith(fetch(e.request).then((r) => {
    const copy = r.clone();
    caches.open(CACHE).then((c) => c.put(e.request, copy));
    return r;
  }).catch(() => caches.match(e.request, matchOpts).then((r) => r || caches.match("index.html"))));
});
