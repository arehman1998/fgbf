// FGBF service worker: makes the site installable and opens offline.
// It never serves stale scores: the live feed (another origin) is not touched, and
// pages, code and data are network-first, falling back to the last copy only when offline.
const VERSION = "202612251900";
const CACHE = "fgbf-" + VERSION;
const SHELL = ["./", "index.html", "css/site.css", "css/signin.css", "css/redesign.css", "css/desktop.css", "js/config.js", "js/backend.js", "js/feedmap.js", "js/flags.js", "js/adapter.js", "js/cdl-events.js", "js/player-dashboard.js", "js/chat.js", "js/app.js", "js/push.js",
  "data/static.json", "manifest.webmanifest", "icons/icon-192.png"];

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

// Network first. For the page itself, if the network hasn't answered in 3 s (weak signal), open the saved copy now;
// the network copy still lands in the cache for next time. The page then fetches live scores on its own.
async function networkFirst(req) {
  const cache = await caches.open(CACHE);
  const saved = () => cache.match(req, { ignoreSearch: true })
    .then(hit => hit || (req.mode === "navigate" ? cache.match("index.html") : null));
  const net = fetch(req, { cache: "no-store" }).then(res => { if (res.ok) cache.put(req, res.clone()); return res; });
  if (req.mode === "navigate") {
    const slow = new Promise(r => setTimeout(r, 3000)).then(saved);
    const first = await Promise.race([net.catch(() => null), slow]);
    if (first) return first;
  }
  try { return await net; }
  catch (err) { const hit = await saved(); if (hit) return hit; throw err; }
}

async function cacheFirst(req) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) cache.put(req, res.clone());
  return res;
}

