// Online: always the newest files. Offline: the saved copy.
// Raise the number in every published change: an app that is already open notices a new version from it.
const CACHE = "kytkentapoyta-v11";
const FILES = ["./", "index.html", "style.css", "manifest.json", "icons/icon-192.png", "icons/icon-512.png",
  ...["app", "circuit", "config", "cpp", "describe", "design", "editor", "folder", "link", "parts", "plan", "sim", "simview", "store", "sync", "tags", "transfer", "write"].map(n => `js/${n}.js`)];

self.addEventListener("install", e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES))); self.skipWaiting(); });
self.addEventListener("activate", e => {
  // other apps on the same address (such as Food & Logistics) keep their own saved copies
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith("kytkentapoyta-") && k !== CACHE).map(k => caches.delete(k)))));
  self.clients.claim();
});
self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || (url.origin !== location.origin && url.hostname !== "www.gstatic.com")) return;
  e.respondWith(fetch(e.request, { cache: "no-cache" }).then(res => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
    return res;
  }).catch(() => caches.match(e.request)));
});
