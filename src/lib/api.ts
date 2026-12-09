/**
 * Calls to the NoteIt API (/api/v1). In development Vite forwards /api and /sanctum to the Laravel service, so
 * requests are same-origin: the browser sends Sanctum's session cookie, and the XSRF-TOKEN cookie goes back as
 * the X-XSRF-TOKEN header.
 */
import { setOffline } from './connection';

const BASE = '/api/v1';

export class ApiError extends Error {
    readonly status: number;
    readonly errors: Record<string, string[]>;

    constructor(message: string, status: number, errors: Record<string, string[]> = {}) {
        super(message);
        this.status = status;
        this.errors = errors;
    }
}

interface RequestOptions {
    /** Let the request finish while the tab is closing. */
    keepalive?: boolean;
    /** Handle 401 yourself (sign-in form, the "who am I" check) instead of signing the user out. */
    allowUnauthorized?: boolean;
}

let onUnauthorized: () => void = () => {};

/** Called when the session has ended (401 or 419): the app goes back to the sign-in page. */
export function setUnauthorizedHandler(handler: () => void): void {
    onUnauthorized = handler;
}

function xsrfToken(): string {
    const match = document.cookie.match(/(?:^|;\s*)XSRF-TOKEN=([^;]*)/);
    return match ? decodeURIComponent(match[1]) : '';
}

/** Sanctum: sets the XSRF-TOKEN cookie. Needed once before signing in. */
export async function fetchCsrfCookie(): Promise<void> {
    await fetch('/sanctum/csrf-cookie', { credentials: 'same-origin', headers: { Accept: 'application/json' } });
}

/** First validation message from a Laravel error payload, if any. */
function firstError(errors: unknown): string | null {
    if (!errors || typeof errors !== 'object') return null;
    const first = Object.values(errors as Record<string, unknown>)[0];
    return Array.isArray(first) ? String(first[0]) : first ? String(first) : null;
}

async function request<T>(method: string, path: string, body?: unknown, options: RequestOptions = {}): Promise<T> {
    let response: Response;
    try {
        response = await fetch(BASE + path, {
            method,
            credentials: 'same-origin',
            keepalive: !!options.keepalive,
            headers: {
                Accept: 'application/json',
                'Content-Type': 'application/json',
                'X-Requested-With': 'XMLHttpRequest',
                'X-XSRF-TOKEN': xsrfToken(),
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

    if ((response.status === 401 || response.status === 419) && !options.allowUnauthorized) {
        onUnauthorized();
        throw new ApiError('Please sign in again.', response.status);
    }
    if (response.status === 204) {
        return null as T;
    }

    let data: { message?: string; errors?: Record<string, string[]> } = {};
    try {
        data = await response.json();
    } catch {
        /* non-JSON body: fall through to the generic error */
    }

    if (!response.ok) {
        throw new ApiError(firstError(data.errors) || data.message || 'Something went wrong.', response.status, data.errors);
    }
    return data as T;
}

export const api = {
    get: <T>(path: string, options?: RequestOptions) => request<T>('GET', path, undefined, options),
    post: <T>(path: string, body?: unknown, options?: RequestOptions) => request<T>('POST', path, body, options),
    patch: <T>(path: string, body: unknown, options?: RequestOptions) => request<T>('PATCH', path, body, options),
    del: (path: string, options?: RequestOptions) => request<null>('DELETE', path, undefined, options),
};

/** Build a query string, skipping empty values. */
export function qs(params: Record<string, string | number | boolean | null | undefined>): string {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => {
        if (value !== undefined && value !== null && value !== '') query.set(key, String(value));
    });
    const text = query.toString();
    return text ? '?' + text : '';
}
