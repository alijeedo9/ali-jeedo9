// Owner rule: every renewal reaches everyone immediately, even readers
// who installed the platform on their home screen. Network-first with
// no-store for the app shell, so a new version is never held back by
// an old cache; cache is only an offline fallback.
const CACHE = "ali-jeedo-v12-20261231";
const SHELL = [
  ".", "index.html", "styles.css", "app.js", "manifest.webmanifest",
  "assets/icon-192.png", "assets/icon-512.png", "assets/frame.jpg", "assets/owner.jpg"
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== self.location.origin) return;
  e.respondWith(
    fetch(e.request, { cache: "no-store" })
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(e.request, copy));
        return res;
      })
      .catch(() => caches.match(e.request))
  );
});
