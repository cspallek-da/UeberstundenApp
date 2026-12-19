const CACHE_NAME = "tbtest2-v26";

const FILES_TO_CACHE = [
    "./",
    "./index.html",
    "./app.js",
    "./zeit.js",
    "./pdf.js",
    "./date-format.js",
    "./settings.js",
    "./style.css",
    "./manifest.json",
    "./impressum.html",
    "./datenschutz.html",
    "./icon-192.png",
    "./icon-512.png"
];

self.addEventListener("install", event => {
    event.waitUntil(
        caches.open(CACHE_NAME).then(cache => cache.addAll(FILES_TO_CACHE))
    );
    self.skipWaiting();
});

self.addEventListener("activate", event => {
    event.waitUntil(
        caches.keys().then(cacheNames => Promise.all(
            cacheNames.map(cacheName => {
                if (cacheName.startsWith("tbtest2-v") && cacheName !== CACHE_NAME) {
                    return caches.delete(cacheName);
                }
            })
        ))
    );
    self.clients.claim();
});

self.addEventListener("fetch", event => {
    event.respondWith(
        caches.match(event.request).then(cachedResponse => cachedResponse || fetch(event.request))
    );
});
