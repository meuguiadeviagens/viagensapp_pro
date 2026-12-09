// Define um nome e versão para o seu cache     
// IMPORTANTE: Mude este nome (ex: v3.1.17) toda vez que atualizar seus arquivos
const CACHE_NAME = 'meu-guia-de-viagens-v3.1.220';   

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
  console.log('[SW] Instalando nova versão...');
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      console.log('[SW] Cacheando arquivos locais essenciais...');
      await cache.addAll(LOCAL_APP_SHELL_URLS);

      console.log('[SW] Cacheando recursos externos...');
      await Promise.allSettled(
        EXTERNAL_URLS.map((url) =>
          cache.add(url).catch((err) => {
            console.warn('[SW] Falha ao cachear recurso externo (ignorado):', url, err);
          })
        )
      );

      console.log('[SW] App Shell cacheado com sucesso.');
    }).catch((error) => {
      console.error('[SW] Falha ao cachear o App Shell local:', error);
    })
  );
});

// --- 2. Evento de Ativação ---
self.addEventListener('activate', (event) => {
  console.log('[SW] Ativando e assumindo o controle...');
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames.map((cacheName) => {
          if (cacheName !== CACHE_NAME) {
            console.log(`[SW] Limpando cache antigo: ${cacheName}`);
            return caches.delete(cacheName);
          }
        })
      );
    }).then(() => {
      return self.clients.claim();
    })
  );
});

// --- 3. Evento de Mensagem ---
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    console.log('[SW] Mensagem SKIP_WAITING recebida. Ativando nova versão...');
    self.skipWaiting();
  }
});

// --- 4. Evento de Fetch ---
self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // --- Estratégia 1: Ignorar Firebase (Sempre ir para a rede) ---
  if (url.origin.includes('firebaseio.com') || url.origin.includes('firebaseapp.com')) {
    return;
  }

  // --- Estratégia 2: Stale-While-Revalidate (Para CDNs e Fontes) ---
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
            .catch(() => cachedResponse); // Evita erro no console quando estiver offline

          return cachedResponse || fetchPromise;
        });
      })
    );
    return;
  }

  // --- Estratégia 3: Cache-First (Para nosso App Shell local e imagens) ---
  event.respondWith(
    caches.match(request)
      .then((response) => {
        if (response) {
          return response;
        }
        
        return fetch(request).then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            return caches.open(CACHE_NAME).then((cache) => {
              cache.put(request, networkResponse.clone());
              return networkResponse;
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
