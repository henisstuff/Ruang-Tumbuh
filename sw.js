/* Service worker Ruang Tumbuh
   - Menyimpan file aplikasi supaya bisa dibuka tanpa internet.
   - Jadwal sholat & surat dari API: coba internet dulu, kalau gagal pakai salinan terakhir.
   - Naikkan angka VERSION setiap kali kamu mengubah file aplikasi, supaya HP mengambil versi baru. */
const VERSION = 'v2-2026-12-10';
const SHELL_CACHE = `rt-shell-${VERSION}`;
const API_CACHE = 'rt-api';

const SHELL_FILES = [
  './',
  './index.html',
  './manifest.json',
  './css/app.css',
  './js/app.js',
  './vendor/leaflet.css',
  './vendor/leaflet.js',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
  './fonts/plus-jakarta-sans-latin-400-normal.woff2',
  './fonts/plus-jakarta-sans-latin-500-normal.woff2',
  './fonts/plus-jakarta-sans-latin-600-normal.woff2',
  './fonts/plus-jakarta-sans-latin-700-normal.woff2',
  './fonts/plus-jakarta-sans-latin-800-normal.woff2',
  './fonts/plus-jakarta-sans-latin-ext-400-normal.woff2',
  './fonts/plus-jakarta-sans-latin-ext-500-normal.woff2',
  './fonts/plus-jakarta-sans-latin-ext-600-normal.woff2',
  './fonts/plus-jakarta-sans-latin-ext-700-normal.woff2',
  './fonts/plus-jakarta-sans-latin-ext-800-normal.woff2',
  './fonts/patrick-hand-latin-400-normal.woff2',
  './fonts/patrick-hand-latin-ext-400-normal.woff2',
  './fonts/amiri-arabic-400-normal.woff2',
  './fonts/amiri-arabic-700-normal.woff2'
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(SHELL_CACHE).then((c) => c.addAll(SHELL_FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('rt-shell-') && k !== SHELL_CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // File aplikasi sendiri: ambil dari cache, perbarui di belakang layar
  if (url.origin === self.location.origin) {
    event.respondWith(
      caches.open(SHELL_CACHE).then(async (cache) => {
        const cached = await cache.match(req, { ignoreSearch: req.mode === 'navigate' });
        const network = fetch(req).then((res) => {
          if (res.ok) cache.put(req, res.clone());
          return res;
        }).catch(() => null);
        if (cached) { event.waitUntil(network); return cached; }
        const res = await network;
        return res || (req.mode === 'navigate' ? cache.match('./index.html') : Response.error());
      })
    );
    return;
  }

  // Jadwal sholat & data surat: internet dulu, cadangan dari cache
  if (url.hostname === 'api.aladhan.com' || url.hostname === 'equran.id') {
    event.respondWith(
      fetch(req).then((res) => {
        if (res.ok) caches.open(API_CACHE).then((c) => c.put(req, res.clone()));
        return res;
      }).catch(() => caches.match(req).then((r) => r || Response.error()))
    );
  }
  // Lainnya (tile peta, audio qari) langsung lewat internet
});

// Ketuk notifikasi → buka / fokus ke aplikasi
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const c of list) if ('focus' in c) return c.focus();
      return self.clients.openWindow('./index.html');
    })
  );
});
