const CACHE_NAME = 'bp-offline-v6';

// Core files needed for full offline Bible, Songs, Dual Screen & local editing.
// Large .mp4 videos and local DB files are intentionally excluded so caching stays fast.
const PRECACHE_APP_SHELL = [
  './',
  './index.html',
  './presenter_display.html',
  './styles.css',
  './app.js',
  './auth.js',
  './ai_config.js',
  './ai_handler.js',
  './manifest.json',
  './demo_slide.json',
  './church_logo.png',
  './favicon-48x48.png',
  './favicon-96x96.png',
  './favicon-192x192.png',
  './favicon.png',
  './favicon.ico'
];

const PRECACHE_HEAVY_DATA = [
  './bible_content.js',
  './song_content.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    // Cache each file independently so a single missing/slow optional file never breaks offline setup.
    const allAssets = [...PRECACHE_APP_SHELL, ...PRECACHE_HEAVY_DATA];
    await Promise.allSettled(
      allAssets.map(async (url) => {
        try {
          const req = new Request(url, { cache: 'reload' });
          const res = await fetch(req);
          if (res && res.ok) {
            await cache.put(url, res);
          }
        } catch (_) {
          // Skip failed asset quietly during install; it can be cached later when online.
        }
      })
    );
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(
      keys
        .filter((key) => key !== CACHE_NAME)
        .map((key) => caches.delete(key))
    );
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  // Never intercept cross-origin requests (Firebase, Google Auth, Gemini, CDNs) or SongSaver (localhost:7777).
  if (url.origin !== self.location.origin) return;

  // Never cache large media videos (.mp4/.webm) or server endpoints.
  const path = url.pathname.toLowerCase();
  if (path.endsWith('.mp4') || path.endsWith('.webm') || path.endsWith('.db')) return;

  // Navigation requests (e.g. index.html or index.html?tv=1): network-first, fallback to cached index.html.
  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const netRes = await fetch(req);
        if (netRes && netRes.ok) {
          const cache = await caches.open(CACHE_NAME);
          cache.put('./index.html', netRes.clone()).catch(() => {});
        }
        return netRes;
      } catch (_) {
        const cache = await caches.open(CACHE_NAME);
        return (
          (await cache.match('./index.html', { ignoreSearch: true })) ||
          (await cache.match('./', { ignoreSearch: true })) ||
          new Response('Offline — please connect once to cache the app.', {
            status: 503,
            headers: { 'Content-Type': 'text/plain; charset=utf-8' }
          })
        );
      }
    })());
    return;
  }

  // Heavy static datasets & images: cache-first for blazing fast reloads and full offline access.
  const isHeavyStatic =
    path.endsWith('bible_content.js') ||
    path.endsWith('song_content.js') ||
    path.endsWith('.png') ||
    path.endsWith('.jpg') ||
    path.endsWith('.jpeg') ||
    path.endsWith('.ico') ||
    path.endsWith('.svg');

  if (isHeavyStatic) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(req, { ignoreSearch: true });
      if (cached) return cached;
      const netRes = await fetch(req);
      if (netRes && netRes.ok) {
        cache.put(req, netRes.clone()).catch(() => {});
      }
      return netRes;
    })());
    return;
  }

  // App code (styles.css, app.js, auth.js, ai_handler.js, html templates):
  // Network-first so online users always get updates, falling back to cache instantly when offline.
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    try {
      const netRes = await fetch(req);
      if (netRes && netRes.ok) {
        cache.put(req, netRes.clone()).catch(() => {});
      }
      return netRes;
    } catch (_) {
      const cached = await cache.match(req, { ignoreSearch: true });
      if (cached) return cached;
      return new Response('Offline — resource not cached yet.', {
        status: 503,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' }
      });
    }
  })());
});
