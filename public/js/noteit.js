/**
 * NoteIt client helpers: a small wrapper around fetch() for the /api/v1 service,
 * plus formatting and UI helpers shared by every page script.
 *
 * Requests are same-origin, so the browser sends the session cookie and Laravel Sanctum
 * authenticates the call (CSRF token travels in the X-CSRF-TOKEN header).
 */
(function (global) {
    'use strict';

    const csrfToken = document.querySelector('meta[name="csrf-token"]')?.content ?? '';

    class ApiError extends Error {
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
        } catch (networkError) {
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
        } catch (e) {
            /* non-JSON body: fall through to the generic error */
        }

        if (!response.ok) {
            throw new ApiError(firstError(data) || data.message || 'Something went wrong.', response.status, data.errors);
        }
        return data;
    }

    const api = {
        get: (path) => request('GET', path),
        post: (path, body) => request('POST', path, body),
        patch: (path, body, options) => request('PATCH', path, body, options),
        del: (path, options) => request('DELETE', path, undefined, options),
    };

    /** Build a query string, skipping empty values. */
    function qs(params) {
        const query = new URLSearchParams();
        Object.entries(params).forEach(([key, value]) => {
            if (value !== undefined && value !== null && value !== '') query.set(key, value);
        });
        const text = query.toString();
        return text ? '?' + text : '';
    }

    /** Escape text before putting it into innerHTML. */
    function esc(value) {
        return String(value ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    const pad = (n) => String(n).padStart(2, '0');

    /** Local calendar-day key, e.g. "2026-12-02". */
    function dayKey(date) {
        return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate());
    }

    /** ISO string from the API -> value for <input type="datetime-local"> (local time). */
    function toLocalInput(iso) {
        const d = new Date(iso);
        return dayKey(d) + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes());
    }

    /** <input type="datetime-local"> value -> ISO string in UTC for the API (null when empty). */
    function fromLocalInput(value) {
        return value ? new Date(value).toISOString() : null;
    }

    function fmtTime(iso) {
        return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    }

    function fmtDay(iso) {
        return new Date(iso).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' });
    }

    function fmtDateTime(iso) {
        return fmtDay(iso) + ', ' + fmtTime(iso);
    }

    /** "just now", "5 min ago", "3 h ago", "yesterday", "4 Dec". */
    function fmtRelative(iso) {
        const diff = (Date.now() - new Date(iso).getTime()) / 1000;
        if (diff < 60) return 'just now';
        if (diff < 3600) return Math.floor(diff / 60) + ' min ago';
        if (diff < 86400) return Math.floor(diff / 3600) + ' h ago';
        if (diff < 172800) return 'yesterday';
        return new Date(iso).toLocaleDateString([], { day: 'numeric', month: 'short' });
    }

    /** "Today", "Tomorrow", "Yesterday" or "Fri, 4 Dec" for a Date. */
    function dayLabel(date) {
        const today = new Date();
        const key = dayKey(date);
        const offset = (d) => dayKey(new Date(today.getFullYear(), today.getMonth(), today.getDate() + d));
        if (key === offset(0)) return 'Today';
        if (key === offset(1)) return 'Tomorrow';
        if (key === offset(-1)) return 'Yesterday';
        return date.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' });
    }

    /** Stable soft colour for an event, so every occurrence of a series looks the same. */
    const COLORS = ['blue', 'purple', 'green', 'orange', 'pink', 'teal', 'brown', 'red'];
    function colorFor(id) {
        return COLORS[Math.abs(Number(id) || 0) % COLORS.length];
    }

    function priorityPill(priority) {
        return `<span class="pill p-${esc(priority)}">${esc(priority.charAt(0).toUpperCase() + priority.slice(1))}</span>`;
    }

    let toastTimer = null;
    /** Short message at the bottom of the page, optionally with one action button (e.g. Undo). */
    function toast(message, action, ms = 2500) {
        const node = document.getElementById('toast');
        if (!node) return;
        node.textContent = message;
        if (action) {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'toast-action';
            button.textContent = action.label;
            button.addEventListener('click', () => { node.hidden = true; action.onClick(); });
            node.append(' ', button);
        }
        node.hidden = false;
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => { node.hidden = true; }, ms);
    }

    /**
     * Delete with Undo instead of "Are you sure?": the item disappears at once and the real request is
     * sent after a few seconds, unless Undo is pressed. Leaving the page sends it straight away (keepalive).
     *   undoable('Deleted "x"', { commit: (keepalive) => api.del(…, { keepalive }), undo: () => … })
     */
    const pendingDeletes = new Set();
    function undoable(message, { commit, undo }, ms = 6000) {
        let settled = false;
        const job = {
            run(keepalive) {
                if (settled) return;
                settled = true;
                clearTimeout(timer);
                pendingDeletes.delete(job);
                Promise.resolve(commit(keepalive)).catch((error) => {
                    undo();
                    toast(error.message || 'Could not delete.');
                });
            },
        };
        const timer = setTimeout(() => job.run(false), ms);
        pendingDeletes.add(job);
        toast(message, {
            label: 'Undo',
            onClick() {
                if (settled) return;
                settled = true;
                clearTimeout(timer);
                pendingDeletes.delete(job);
                undo();
                toast('Restored');
            },
        }, ms);
    }
    window.addEventListener('pagehide', () => pendingDeletes.forEach((job) => job.run(true)));

    function debounce(fn, ms) {
        let timer;
        return (...args) => {
            clearTimeout(timer);
            timer = setTimeout(() => fn(...args), ms);
        };
    }

    // Sidebar open/close on small screens.
    document.addEventListener('click', (event) => {
        if (event.target.closest('#sb-open')) document.body.classList.add('sb-visible');
        else if (event.target.closest('#sb-close, #sb-backdrop')) document.body.classList.remove('sb-visible');
    });

    // Theme: system → light → dark. The inline script in the layout applies it before first paint.
    const THEME_KEY = 'noteit.theme';
    const THEMES = { system: ['🖥️', 'Theme: system'], light: ['☀️', 'Theme: light'], dark: ['🌙', 'Theme: dark'] };
    const darkQuery = window.matchMedia('(prefers-color-scheme: dark)');
    function themeChoice() {
        try { return THEMES[localStorage.getItem(THEME_KEY)] ? localStorage.getItem(THEME_KEY) : 'system'; } catch (e) { return 'system'; }
    }
    function applyTheme() {
        const choice = themeChoice();
        const dark = choice === 'dark' || (choice === 'system' && darkQuery.matches);
        document.documentElement.dataset.theme = dark ? 'dark' : 'light';
        const button = document.getElementById('theme-toggle');
        if (button) {
            button.textContent = THEMES[choice][0];
            button.title = THEMES[choice][1] + ' (click to change)';
            button.setAttribute('aria-label', THEMES[choice][1]);
        }
    }
    darkQuery.addEventListener('change', applyTheme);
    document.addEventListener('click', (event) => {
        if (!event.target.closest('#theme-toggle')) return;
        const order = Object.keys(THEMES);
        const next = order[(order.indexOf(themeChoice()) + 1) % order.length];
        try { localStorage.setItem(THEME_KEY, next); } catch (e) { /* private mode: applies to this page only */ }
        applyTheme();
        if (next !== 'system') document.documentElement.dataset.theme = next;
    });
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', applyTheme); else applyTheme();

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
    function setOffline(offline) {
        const banner = document.getElementById('offline-banner');
        if (banner) banner.hidden = !offline;
        document.documentElement.classList.toggle('is-offline', offline);
    }
    window.addEventListener('online', () => setOffline(false));
    window.addEventListener('offline', () => setOffline(true));
    if (navigator.onLine === false) {
        if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setOffline(true)); else setOffline(true);
    }

    // ---------------------------------------------------------------------------------------------
    // Keyboard shortcuts: one registry for every page, plus a "?" help sheet that lists them.
    //   shortcut('n', 'New page', () => …)        single key
    //   shortcut('g n', 'Go to Notes', () => …)   g, then n (within a second)
    //   shortcut('⌘ B', 'Bold', null, 'Editor')    listed in the help only (handled elsewhere)
    // Single keys are ignored while typing in a field and while a dialog is open.
    // ---------------------------------------------------------------------------------------------
    const shortcuts = [];
    const isMac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

    function shortcut(keys, label, run, group = 'This page') {
        shortcuts.push({ keys, label, run, group });
    }

    /** "g n" -> g then n; "⌘ K" -> ⌘ K (Ctrl K off the Mac). */
    function keysHtml(keys) {
        const kbd = (k) => `<kbd class="kbd">${esc(k === '⌘' && !isMac ? 'Ctrl' : ({ ArrowLeft: '←', ArrowRight: '→', Escape: 'Esc' }[k] || k))}</kbd>`;
        const parts = keys.split(' ');
        return keys.startsWith('g ') ? parts.map(kbd).join('<span class="then">then</span>') : parts.map(kbd).join('');
    }

    function showShortcuts() {
        let sheet = document.getElementById('shortcut-sheet');
        if (!sheet) {
            sheet = document.createElement('dialog');
            sheet.id = 'shortcut-sheet';
            sheet.className = 'modal shortcut-sheet';
            sheet.setAttribute('aria-label', 'Keyboard shortcuts');
            sheet.addEventListener('click', (event) => {
                if (event.target === sheet || event.target.closest('[data-close]')) sheet.close();
            });
            document.body.append(sheet);
        }
        const groups = [...new Set(shortcuts.map((s) => s.group))];
        sheet.innerHTML = `<div class="modal-head"><strong>Keyboard shortcuts</strong>
                <button type="button" class="icon-btn" data-close aria-label="Close">✕</button></div>
            <div class="shortcut-groups">${groups.map((group) => `
                <section><h3>${esc(group)}</h3><dl>${shortcuts.filter((s) => s.group === group).map((s) => `
                    <div><dt>${esc(s.label)}</dt><dd>${keysHtml(s.keys)}</dd></div>`).join('')}
                </dl></section>`).join('')}</div>`;
        if (!sheet.open) sheet.showModal();
    }

    let gPressedAt = 0;
    document.addEventListener('keydown', (event) => {
        if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
        if (event.target.closest('input, textarea, select, [contenteditable="true"], [contenteditable=""]')) return;
        if (document.querySelector('dialog[open]')) return;

        const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
        let combo = event.key === '?' ? '?' : key;
        if (gPressedAt && Date.now() - gPressedAt < 1000) {
            combo = 'g ' + key;
            gPressedAt = 0;
        } else if (key === 'g' && shortcuts.some((s) => s.keys.startsWith('g '))) {
            gPressedAt = Date.now();
            return;
        }

        const match = shortcuts.find((s) => s.run && s.keys === combo);
        if (match) {
            event.preventDefault();
            match.run(event);
        }
    });

    shortcut('?', 'Show keyboard shortcuts', showShortcuts, 'Anywhere');
    shortcut('⌘ K', 'Search, or run a command', null, 'Anywhere');
    shortcut('g d', 'Go to Dashboard', () => { location.href = '/dashboard'; }, 'Anywhere');
    shortcut('g n', 'Go to Notes', () => { location.href = '/notes'; }, 'Anywhere');
    shortcut('g t', 'Go to To-dos', () => { location.href = '/todos'; }, 'Anywhere');
    shortcut('g c', 'Go to Calendar', () => { location.href = '/calendar'; }, 'Anywhere');

    global.NoteIt = { api, ApiError, qs, esc, pad, dayKey, toLocalInput, fromLocalInput, fmtTime, fmtDay, fmtDateTime, fmtRelative, dayLabel, colorFor, priorityPill, toast, undoable, debounce, shortcut, showShortcuts };
})(window);
