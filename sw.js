// Define um nome e versão para o seu cache
// IMPORTANTE: Mude este nome toda vez que atualizar arquivos locais
const CACHE_NAME = 'meu-guia-de-viagens-v3.1.23';

// 1. Arquivos LOCAIS essenciais (obrigatórios para o modo offline)
const LOCAL_APP_SHELL_URLS = [
  './',
  './app.html',
  './tailwind.js',
  './manifest.json',
  './logo_meuguiadeviagens.png',
  './favicon.png'
];

// 2. Recursos EXTERNOS (se algum falhar na instalação, não quebra o cache local)
const EXTERNAL_URLS = [
  'https://cdn.jsdelivr.net/npm/sortablejs@latest/Sortable.min.js',
  'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap',
  'https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js',
  'https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js',
  'https://www.gstatic.com/firebasejs/11.6.1/firebase-database.js'
];

// --- 1. Evento de Instalação ---
self.addEventListener('install', (event) => {
  console.log('[SW] Instalando nova versão:', CACHE_NAME);
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      // Busca os arquivos locais direto do servidor (ignora cache HTTP antigo)
      await Promise.all(
        LOCAL_APP_SHELL_URLS.map(async (url) => {
          const response = await fetch(new Request(url, { cache: 'reload' }));
          if (response && response.status === 200) {
            await cache.put(url, response);
          }
        })
      );

      // Cacheia recursos externos sem quebrar se algum falhar
      await Promise.allSettled(
        EXTERNAL_URLS.map((url) =>
          cache.add(url).catch((err) => {
            console.warn('[SW] Falha ao cachear recurso externo (ignorado):', url, err);
          })
        )
      );

      // Assume imediatamente sem risco de ficar travado em "waiting"
      return self.skipWaiting();
    }).catch((error) => {
      console.error('[SW] Falha ao cachear o App Shell local:', error);
    })
  );
});

// --- 2. Evento de Ativação ---
self.addEventListener('activate', (event) => {
  console.log('[SW] Ativando e limpando caches antigos...');
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames.map((cacheName) => {
          if (cacheName !== CACHE_NAME) {
            console.log(`[SW] Removendo cache antigo: ${cacheName}`);
            return caches.delete(cacheName);
          }
        })
      );
    }).then(() => self.clients.claim())
  );
});

// --- 3. Evento de Mensagem (mantido por compatibilidade com app.html) ---
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

// --- 4. Evento de Fetch ---
self.addEventListener('fetch', (event) => {
  const { request } = event;

  // Ignora requisições que não sejam GET
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // --- Estratégia 1: Ignorar Firebase (Sempre ir para a rede) ---
  if (url.origin.includes('firebaseio.com') || url.origin.includes('firebaseapp.com')) {
    return;
  }

  // --- Estratégia 2: Network-First para páginas HTML (app.html / raiz) ---
  // Online: pega sempre a versão mais nova do servidor e atualiza o cache.
  // Offline: entrega imediatamente a última versão salva no cache.
  if (request.mode === 'navigate' || url.pathname.endsWith('.html')) {
    event.respondWith(
      fetch(new Request(request.url, { cache: 'no-cache' }))
        .then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            const responseClone = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => {
              cache.put(request, responseClone);
            });
          }
          return networkResponse;
        })
        .catch(async () => {
          const cachedResponse = await caches.match(request, { ignoreSearch: true });
          return cachedResponse || caches.match('./app.html');
        })
    );
    return;
  }

  // --- Estratégia 3: Stale-While-Revalidate (Para CDNs e Fontes) ---
  if (url.origin.includes('cdn.jsdelivr.net') ||
      url.origin.includes('fonts.googleapis.com') ||
      url.origin.includes('fonts.gstatic.com') ||
      url.origin.includes('gstatic.com')) {
    event.respondWith(
      caches.open(CACHE_NAME).then((cache) => {
        return cache.match(request).then((cachedResponse) => {
          const fetchPromise = fetch(request)
            .then((networkResponse) => {
              if (networkResponse && networkResponse.status === 200) {
                cache.put(request, networkResponse.clone());
              }
              return networkResponse;
            })
            .catch(() => cachedResponse);

          return cachedResponse || fetchPromise;
        });
      })
    );
    return;
  }

  // --- Estratégia 4: Cache-First (Para tailwind.js, logo, ícones e imagens) ---
  event.respondWith(
    caches.match(request)
      .then((response) => {
        if (response) return response;

        return fetch(request).then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            const responseClone = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => {
              cache.put(request, responseClone);
            });
          }
          return networkResponse;
        });
      })
      .catch((error) => {
        console.error('[SW] Falha no fetch:', request.url, error);
      })
  );
});
