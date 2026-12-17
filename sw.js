
const CACHE = "chess-master-shell-v62";

const FILES = [
  "./",
  "./index.html",
  "./app.js",
  "./chess3d.js",
  "./engine/stockfish-19-lite-single.js",
  "./engine/stockfish-19-lite-single.wasm",
  "./engine/stockfish-19-single.js",
  "./engine/stockfish-19-single.wasm",
  "./manifest.webmanifest",
  "./icon-192.png",
  "./icon-512.png",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "https://cdn.jsdelivr.net/npm/chess.js@1.4.0/+esm",
  "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js",
  "./portraits/jack.svg",
  "./portraits/beata.svg",
  "./portraits/norbert.svg",
  "./portraits/grazyna.svg",
  "./portraits/andrzej.svg",
  "./portraits/barbara.svg",
  "./portraits/marek.svg",
  "./portraits/aleksandra.svg",
  "./portraits/krzysztof.svg",
  "./portraits/grandmaster.svg"
];

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE)
      .then(cache => cache.addAll(FILES))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys
          .filter(key => key.startsWith("chess-master-") && key !== CACHE)
          .map(key => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", event => {
  if (event.request.method !== "GET") return;
  event.respondWith(
    caches.match(event.request).then(cached => {
      if (cached) return cached;
      return fetch(event.request).then(response => {
        if (response && (response.ok || response.type === "opaque")) {
          const copy = response.clone();
          caches.open(CACHE).then(cache => cache.put(event.request, copy)).catch(() => {});
        }
        return response;
      });
    })
  );
});
