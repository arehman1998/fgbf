// FGBF service worker: makes the site installable and opens offline.
// It never serves stale scores: the live feed (another origin) is not touched, and
// pages, code and data are network-first, falling back to the last copy only when offline.
const VERSION = "202612111945";
const CACHE = "fgbf-" + VERSION;
const SHELL = ["./", "index.html", "css/site.css", "js/config.js", "js/feedmap.js", "js/flags.js", "js/adapter.js", "js/app.js",
  "data/sample.json", "data/static.json", "manifest.webmanifest", "icons/icon-192.png"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).catch(() => {}).then(() => self.skipWaiting()));
});

self.addEventListener("activate", e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith("fgbf-") && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return; // feed, lineup form, fonts: straight to the network
  const isStatic = /\/(logos|icons)\//.test(url.pathname);
  e.respondWith(isStatic ? cacheFirst(req) : networkFirst(req));
});

async function networkFirst(req) {
  const cache = await caches.open(CACHE);
  try {
    const res = await fetch(req, { cache: "no-store" });
    if (res.ok) cache.put(req, res.clone());
    return res;
  } catch (err) {
    const hit = await cache.match(req, { ignoreSearch: true }) ||
      (req.mode === "navigate" ? await cache.match("index.html") : null);
    if (hit) return hit;
    throw err;
  }
}

async function cacheFirst(req) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) cache.put(req, res.clone());
  return res;
}
