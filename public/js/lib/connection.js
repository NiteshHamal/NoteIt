/** Installable app + offline support: service worker, offline banner, and wiping saved copies on logout. */

// Installable app + offline copies (public/sw.js).
if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
}

// Logging out: wipe this user's saved pages and data before the form is sent.
document.addEventListener('submit', async (event) => {
    const form = event.target;
    if (form.id !== 'logout-form' || form.dataset.cleared) return;
    event.preventDefault();
    try {
        if ('caches' in window) await Promise.all(['noteit-pages', 'noteit-data'].map((name) => caches.delete(name)));
    } finally {
        form.dataset.cleared = '1';
        form.submit();
    }
});

// Offline banner: shown when the browser says so, or when a request had to be answered from saved copies.
export function setOffline(offline) {
    const banner = document.getElementById('offline-banner');
    if (banner) banner.hidden = !offline;
    document.documentElement.classList.toggle('is-offline', offline);
}
window.addEventListener('online', () => setOffline(false));
window.addEventListener('offline', () => setOffline(true));
if (navigator.onLine === false) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setOffline(true)); else setOffline(true);
}
