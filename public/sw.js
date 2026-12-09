/**
 * NoteIt service worker (production builds only): makes the app installable and lets it open without a connection.
 *
 *  - pages (navigations):     network first; offline, the saved app shell (index.html) is used, and React routes it
 *  - /assets/* (Vite build):  file names carry a content hash, so a cached copy is always right: cache first
 *  - icons, favicon:          from the cache, refreshed in the background
 *  - GET /api/v1/*:           network first; the last good answer is used when offline (read-only)
 *  - anything else (POST, PATCH, DELETE, /sanctum, other sites): straight to the network
 *
 * The user's data copies (noteit-data) are wiped when they sign out; the app files hold nothing personal.
 */
const VERSION = 'v4';
const APP = 'noteit-app-' + VERSION;
const DATA = 'noteit-data';
const SHELL = '/index.html';

self.addEventListener('install', (event) => {
    event.waitUntil(caches.open(APP).then((cache) => cache.addAll([SHELL, '/favicon.svg', '/icons/icon-192.png'])).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
    event.waitUntil((async () => {
        const keys = await caches.keys();
        await Promise.all(keys.filter((k) => k.startsWith('noteit-') && k !== APP && k !== DATA).map((k) => caches.delete(k)));
        await self.clients.claim();
    })());
});

/** A saved copy, marked so the app can tell the user it is offline. */
function markOffline(response) {
    const headers = new Headers(response.headers);
    headers.set('X-NoteIt-Offline', '1');
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

async function navigation(request) {
    const cache = await caches.open(APP);
    try {
        const response = await fetch(request);
        if (response.ok && response.type === 'basic') cache.put(SHELL, response.clone());
        return response;
    } catch {
        return (await cache.match(SHELL)) || Response.error();
    }
}

async function apiData(request) {
    const cache = await caches.open(DATA);
    try {
        const response = await fetch(request);
        if (response.ok && response.type === 'basic') cache.put(request, response.clone());
        return response;
    } catch {
        const copy = await cache.match(request);
        if (copy) return markOffline(copy);
        return new Response(JSON.stringify({ message: 'You’re offline and this hasn’t been saved on this device yet.' }), {
            status: 503,
            headers: { 'Content-Type': 'application/json', 'X-NoteIt-Offline': '1' },
        });
    }
}

async function cacheFirst(request) {
    const cache = await caches.open(APP);
    const copy = await cache.match(request);
    if (copy) return copy;
    const response = await fetch(request);
    if (response.ok) cache.put(request, response.clone());
    return response;
}

async function staleWhileRevalidate(event) {
    const cache = await caches.open(APP);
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

    if (request.mode === 'navigate') event.respondWith(navigation(request));
    else if (url.pathname.startsWith('/api/v1/')) event.respondWith(apiData(request));
    else if (url.pathname.startsWith('/assets/')) event.respondWith(cacheFirst(request));
    else if (url.pathname.startsWith('/icons/') || url.pathname === '/favicon.svg') event.respondWith(staleWhileRevalidate(event));
});
