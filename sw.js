// Works offline: the app's files are kept on the phone. When online, a newer
// version is fetched in the background and used the next time you open the app.
const CACHE = "thor-12";
const FILES = ["./", "app.js", "calc.js", "chart.js", "store.js", "seed.js", "themes.js", "style.css", "manifest.webmanifest", "icon.svg", "icon-180.png", "icon-512.png"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  e.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const key = url.pathname.endsWith("/index.html") ? url.pathname.replace(/index\.html$/, "") : url.pathname;
      const hit = await cache.match(key, { ignoreSearch: true });
      const net = fetch(e.request, { cache: "no-cache" })
        .then((res) => {
          if (res.ok) cache.put(key, res.clone());
          return res;
        })
        .catch(() => hit);
      return hit || net;
    })
  );
});
