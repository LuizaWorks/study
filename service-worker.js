/**
 * STUDYRECALL PRO — service-worker.js
 * PWA: cache offline básico para assets estáticos
 * O Firebase (Firestore/Auth) requer conexão e não é cacheado aqui.
 */

const CACHE_NAME = 'studyrecall-v1';

// Assets que serão cacheados para uso offline
const ASSETS = [
  '/',
  '/index.html',
  '/css/style.css',
  '/js/script.js',
  '/manifest.json',
];

/* ---- INSTALL: pré-cacheia assets ---- */
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(ASSETS).catch((e) => {
        console.warn('[SW] Falha ao cachear alguns assets:', e);
      });
    })
  );
  self.skipWaiting();
});

/* ---- ACTIVATE: limpa caches antigos ---- */
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))
      );
    })
  );
  self.clients.claim();
});

/* ---- FETCH: serve do cache se offline, senão busca na rede ---- */
self.addEventListener('fetch', (event) => {
  // Ignora requests de terceiros (Firebase, CDNs etc.)
  if (!event.request.url.startsWith(self.location.origin)) return;
  // Ignora requests que não são GET
  if (event.request.method !== 'GET') return;

  event.respondWith(
    caches.match(event.request).then((cached) => {
      if (cached) return cached;
      return fetch(event.request).then((response) => {
        // Cacheia a resposta se for válida
        if (response && response.status === 200 && response.type === 'basic') {
          const toCache = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, toCache));
        }
        return response;
      }).catch(() => {
        // Offline e não está no cache: retorna o index.html como fallback
        if (event.request.destination === 'document') {
          return caches.match('/index.html');
        }
      });
    })
  );
});
