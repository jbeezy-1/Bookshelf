// Bookshelf offline cache.
// Opens from the cache straight away (fast on bad signal, works offline), then checks every file in the background.
// When a file has changed, the new copy is cached and the page is told so it can offer a reload.
// No version to bump: changed files are picked up automatically. Change CACHE only if the cache layout itself changes.
const CACHE = "bookshelf-cache-v2";
const FILES = ["./", "index.html", "app-core.js", "app-home.js", "app-discover.js", "app-pages.js", "app.js", "stats.js", "model.js", "catalog.js", "catalog-new.js", "catalog-tags.js", "catalog-blurbs.js", "catalog-fields.js",
  "manifest.webmanifest", "icon-192.png", "icon-512.png",
  "fonts/jetbrainsmono-latin.woff2", "fonts/jetbrainsmono-latin-ext.woff2", "fonts/literata-latin.woff2", "fonts/literata-latin-ext.woff2"];
self.addEventListener("install", e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
const stamp = r => r && (r.headers.get("etag") || r.headers.get("last-modified") || r.headers.get("content-length"));
let notified = false;
async function tell(){ if(notified) return; notified = true; (await self.clients.matchAll({type:"window"})).forEach(c => c.postMessage({type:"updated"})); setTimeout(()=>{ notified = false; }, 60000); }
self.addEventListener("fetch", e => {
  const req = e.request, url = new URL(req.url);
  if(req.method !== "GET" || url.origin !== location.origin) return; // Open Library goes straight to the network
  const key = req.mode === "navigate" ? "index.html" : url.pathname.endsWith("/") ? "./" : req;
  e.respondWith(caches.open(CACHE).then(async c => {
    const hit = await c.match(key, {ignoreSearch:true});
    const net = fetch(req, {cache:"no-cache"}).then(r => {
      if(r && r.ok && r.type === "basic"){ const changed = hit && stamp(hit) !== stamp(r); c.put(key, r.clone()); if(changed) tell(); }
      return r;
    }).catch(() => null);
    if(hit){ e.waitUntil(net); return hit; }
    return (await net) || (await c.match("index.html")) || Response.error();
  }));
});
