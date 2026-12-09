/**
 * Calls to the NoteIt service (/api/v1). Requests are same-origin, so the browser sends the session cookie and
 * Laravel Sanctum authenticates them; the CSRF token travels in the X-CSRF-TOKEN header.
 */
import { setOffline } from './connection.js';

const csrfToken = document.querySelector('meta[name="csrf-token"]')?.content ?? '';

export class ApiError extends Error {
    constructor(message, status, errors) {
        super(message);
        this.status = status;
        this.errors = errors || {};
    }
}

/** First validation message from a Laravel error payload, if any. */
function firstError(data) {
    const errors = data && data.errors;
    if (!errors) return null;
    const first = Object.values(errors)[0];
    return Array.isArray(first) ? first[0] : first;
}

async function request(method, path, body, options = {}) {
    let response;
    try {
        response = await fetch('/api/v1' + path, {
            method,
            credentials: 'same-origin',
            keepalive: !!options.keepalive, // lets a save finish while the page is closing
            headers: {
                'Accept': 'application/json',
                'Content-Type': 'application/json',
                'X-CSRF-TOKEN': csrfToken,
                'X-Requested-With': 'XMLHttpRequest',
            },
            body: body === undefined ? undefined : JSON.stringify(body),
        });
    } catch {
        setOffline(true);
        const offline = navigator.onLine === false;
        throw new ApiError(method === 'GET'
            ? (offline ? 'You’re offline.' : 'Could not reach NoteIt. Check your connection.')
            : (offline ? 'You’re offline, so this wasn’t saved.' : 'Could not reach NoteIt, so this wasn’t saved.'), 0);
    }

    // the service worker answered with a saved copy (or nothing) because the network is down
    setOffline(response.headers.get('X-NoteIt-Offline') === '1');

    if (response.status === 401) {
        window.location.href = '/login';
        throw new ApiError('Please log in again.', 401);
    }
    if (response.status === 204) {
        return null;
    }

    let data = {};
    try {
        data = await response.json();
    } catch {
        /* non-JSON body: fall through to the generic error */
    }

    if (!response.ok) {
        throw new ApiError(firstError(data) || data.message || 'Something went wrong.', response.status, data.errors);
    }
    return data;
}

export const api = {
    get: (path) => request('GET', path),
    post: (path, body) => request('POST', path, body),
    patch: (path, body, options = {}) => (options.keepalive && beacon('PATCH', path, body)) || request('PATCH', path, body, options),
    del: (path, options = {}) => (options.keepalive && beacon('DELETE', path)) || request('DELETE', path, undefined, options),
};

/**
 * Send a request while the page is closing. sendBeacon is delivered even after the page is gone and,
 * unlike fetch(keepalive), is not lost when a service worker controls the page. It can only POST, so the
 * real method travels as Laravel's _method field. Returns a resolved promise, or null if it was not queued.
 */
function beacon(method, path, body = {}) {
    if (!navigator.sendBeacon) return null;
    const form = new FormData();
    form.append('_method', method);
    form.append('_token', csrfToken);
    Object.entries(body).forEach(([key, value]) => form.append(key, value ?? ''));
    return navigator.sendBeacon('/api/v1' + path, form) ? Promise.resolve(null) : null;
}

/** Build a query string, skipping empty values. */
export function qs(params) {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => {
        if (value !== undefined && value !== null && value !== '') query.set(key, value);
    });
    const text = query.toString();
    return text ? '?' + text : '';
}
