/**
 * NoteIt service worker: makes the app installable and lets it open without a connection.
 *
 *  - app files (CSS, JS, icons): served from the cache, refreshed in the background
 *  - pages and GET /api/v1/*:     network first; the last good copy is used when offline (read-only)
 *  - anything else (POST, PATCH, DELETE, other sites): straight to the network
 *
 * Personal copies (pages + API data) are wiped on logout and whenever the login page is shown.
 */
const VERSION = 'v3';
const STATIC = 'noteit-static-' + VERSION;
const PAGES = 'noteit-pages';
const DATA = 'noteit-data';

const APP_FILES = [
    '/offline.html',
    '/css/noteit.css',
    '/js/noteit.js',
    '/js/lib/api.js',
    '/js/lib/format.js',
    '/js/lib/ui.js',
    '/js/lib/shortcuts.js',
    '/js/lib/theme.js',
    '/js/lib/connection.js',
    '/js/palette.js',
    '/js/dashboard.js',
    '/js/notes.js',
    '/js/editor/editor.js',
    '/js/editor/markdown.js',
    '/js/editor/caret.js',
    '/js/todos.js',
    '/js/calendar.js',
    '/favicon.svg',
    '/icons/icon-192.png',
];

const NO_PAGE_CACHE = ['/login', '/register', '/logout'];

self.addEventListener('install', (event) => {
    event.waitUntil(caches.open(STATIC).then((cache) => cache.addAll(APP_FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
    event.waitUntil((async () => {
        const keys = await caches.keys();
        await Promise.all(keys.filter((k) => k.startsWith('noteit-static-') && k !== STATIC).map((k) => caches.delete(k)));
        await self.clients.claim();
    })());
});

/** A saved copy, marked so the page can tell the user it is offline. */
function markOffline(response) {
    const headers = new Headers(response.headers);
    headers.set('X-NoteIt-Offline', '1');
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

/** Try the network; keep a copy of good answers; fall back to the copy when the network fails. */
async function networkFirst(request, cacheName, { fallback, store = true } = {}) {
    const cache = await caches.open(cacheName);
    try {
        const response = await fetch(request);
        if (store && response.ok && !response.redirected && response.type === 'basic') {
            cache.put(request, response.clone());
        }
        return response;
    } catch (error) {
        const copy = await cache.match(request);
        if (copy) return markOffline(copy);
        if (fallback) return fallback();
        throw error;
    }
}

async function staleWhileRevalidate(event) {
    const cache = await caches.open(STATIC);
    const copy = await cache.match(event.request, { ignoreSearch: true });
    const refresh = fetch(event.request).then((response) => {
        if (response.ok) cache.put(event.request, response.clone());
        return response;
    });
    if (copy) {
        event.waitUntil(refresh.catch(() => {}));
        return copy;
    }
    return refresh;
}

self.addEventListener('fetch', (event) => {
    const { request } = event;
    const url = new URL(request.url);
    if (request.method !== 'GET' || url.origin !== self.location.origin) return;
    if (url.pathname.startsWith('/api/internal/')) return;

    if (request.mode === 'navigate') {
        event.respondWith(networkFirst(request, PAGES, {
            store: !NO_PAGE_CACHE.includes(url.pathname),
            fallback: async () => (await caches.match(url.pathname, { cacheName: PAGES, ignoreSearch: true }))
                || caches.match('/offline.html', { cacheName: STATIC }),
        }));
        return;
    }

    if (url.pathname.startsWith('/api/v1/')) {
        event.respondWith(networkFirst(request, DATA, {
            fallback: () => new Response(JSON.stringify({ message: 'You’re offline and this hasn’t been saved on this device yet.' }), {
                status: 503,
                headers: { 'Content-Type': 'application/json', 'X-NoteIt-Offline': '1' },
            }),
        }));
        return;
    }

    if (/^\/(css|js|icons)\//.test(url.pathname) || url.pathname === '/favicon.svg') {
        event.respondWith(staleWhileRevalidate(event));
    }
});

self.addEventListener('message', (event) => {
    if (event.data === 'clear-personal-data') {
        event.waitUntil(Promise.all([caches.delete(PAGES), caches.delete(DATA)]));
    }
});
