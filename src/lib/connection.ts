/** Offline state (for the banner), the service worker, and wiping saved copies when the user signs out. */
import { useSyncExternalStore } from 'react';

let offline = typeof navigator !== 'undefined' && navigator.onLine === false;
const listeners = new Set<() => void>();

export function setOffline(value: boolean): void {
    if (value === offline) return;
    offline = value;
    document.documentElement.classList.toggle('is-offline', value);
    listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
}

export function useOffline(): boolean {
    return useSyncExternalStore(subscribe, () => offline);
}

window.addEventListener('online', () => setOffline(false));
window.addEventListener('offline', () => setOffline(true));

/** Installable app + offline copies (public/sw.js). Only in production builds: it would cache Vite's dev files. */
export function registerServiceWorker(): void {
    if (import.meta.env.PROD && 'serviceWorker' in navigator) {
        window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
    }
}

/** Signed out: drop the copies of this user's data that the service worker kept for offline use. */
export async function clearPersonalCopies(): Promise<void> {
    if ('caches' in window) await Promise.all(['noteit-data'].map((name) => caches.delete(name)));
}
