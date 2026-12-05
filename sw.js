const CACHE_NAME = 'music-player-v13';
const urlsToCache = [
  // 关键：移除 './'，避免缓存重定向
  './index.html',
  './manifest.json',
  './cover.jpg',
  './sw.js',
  './playlist.json',
  './admin.html',
  './admin.js'
];

// 安装 Service Worker 并缓存文件
self.addEventListener('install', event => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => cache.addAll(urlsToCache))
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(names.map(n => n === CACHE_NAME ? null : caches.delete(n)));
      self.clients.claim();
    })()
  );
});

// 拦截网络请求，优先使用缓存
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  const AUDIO_EXTS = ['.mp3', '.ogg', '.wav'];
  const isAudio = AUDIO_EXTS.some(ext => url.pathname.endsWith(ext)) || event.request.destination === 'audio';
  const isLyrics = url.pathname.endsWith('.lrc');
  // 歌单随时会改：网络优先，保证加歌后立刻可见
  const isData = url.pathname.endsWith('/playlist.json');
  if (event.request.mode === 'navigate') {
    event.respondWith(handleNavigation(event.request));
    return;
  }

  // 关键：音频完全绕过 SW，避免后台因 SW 挂起而暂停
  if (isAudio) {
    event.respondWith(fetch(event.request));
    return;
  }

  if (isData) {
    event.respondWith(networkFirstCache(event.request));
    return;
  }

  if (isLyrics) {
    event.respondWith(networkFirstCache(event.request));
    return;
  }

  event.respondWith(cacheFirst(event.request));
});

async function handleNavigation(req) {
  try {
    const resp = await fetch(req);
    // Safari：如果响应带有重定向痕迹，二次抓取最终 URL 获得“非重定向响应”
    if (!resp.redirected) return resp;
    return fetch(resp.url, { cache: 'no-store' });
  } catch (e) {
    // 离线兜底到已缓存的 index.html（它本身不应为重定向）
    const cached = await caches.match('./index.html');
    return cached || new Response('offline', { status: 503 });
  }
}

function cacheFirst(req) {
  return caches.match(req).then(res => res || fetch(req));
}

function networkFirstCache(req) {
  return fetch(req)
    .then(resp => {
      const copy = resp.clone();
      caches.open(CACHE_NAME).then(cache => cache.put(req, copy));
      return resp;
    })
    .catch(() => caches.match(req));
}