const CACHE_NAME = "timebalance-v36";

const FILES_TO_CACHE = [
    "./",
    "./index.html",
    "./app.js",
    "./abrechnung.js",
    "./zeit.js",
    "./feiertage.js",
    "./extras.js",
    "./dashboard.js",
    "./plan.js",
    "./beruf.js",
    "./lohn.js",
    "./pdf.js",
    "./vendor/pdfmake.min.js",
    "./vendor/vfs_fonts.js",
    "./date-format.js",
    "./settings.js",
    "./style.css",
    "./manifest.json",
    "./impressum.html",
    "./datenschutz.html",
    "./clock-180.png",
    "./clock-192.png",
    "./clock-512.png"
];

self.addEventListener("install", event => {
    event.waitUntil(
        caches.open(CACHE_NAME).then(cache => cache.addAll(FILES_TO_CACHE.map(path => new Request(path, { cache: "reload" }))))
    );
    self.skipWaiting();
});

self.addEventListener("activate", event => {
    event.waitUntil(
        caches.keys().then(cacheNames => Promise.all(
            cacheNames.map(cacheName => {
                if (cacheName.startsWith("timebalance-v") && cacheName !== CACHE_NAME) {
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
