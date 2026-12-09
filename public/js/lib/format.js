/** Escaping and date/time formatting shared by every page. Dates come from the API in UTC (ISO 8601). */

/** Escape text before putting it into innerHTML. */
export function esc(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

export const pad = (n) => String(n).padStart(2, '0');

/** Local calendar-day key, e.g. "2026-12-02". */
export function dayKey(date) {
    return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate());
}

/** ISO string from the API -> value for <input type="datetime-local"> (local time). */
export function toLocalInput(iso) {
    const d = new Date(iso);
    return dayKey(d) + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes());
}

/** <input type="datetime-local"> value -> ISO string in UTC for the API (null when empty). */
export function fromLocalInput(value) {
    return value ? new Date(value).toISOString() : null;
}

export function fmtTime(iso) {
    return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function fmtDay(iso) {
    return new Date(iso).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' });
}

export function fmtDateTime(iso) {
    return fmtDay(iso) + ', ' + fmtTime(iso);
}

/** "just now", "5 min ago", "3 h ago", "yesterday", "4 Dec". */
export function fmtRelative(iso) {
    const diff = (Date.now() - new Date(iso).getTime()) / 1000;
    if (diff < 60) return 'just now';
    if (diff < 3600) return Math.floor(diff / 60) + ' min ago';
    if (diff < 86400) return Math.floor(diff / 3600) + ' h ago';
    if (diff < 172800) return 'yesterday';
    return new Date(iso).toLocaleDateString([], { day: 'numeric', month: 'short' });
}

/** "Today", "Tomorrow", "Yesterday" or "Fri, 4 Dec" for a Date. */
export function dayLabel(date) {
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
export function colorFor(id) {
    return COLORS[Math.abs(Number(id) || 0) % COLORS.length];
}

export function priorityPill(priority) {
    return `<span class="pill p-${esc(priority)}">${esc(priority.charAt(0).toUpperCase() + priority.slice(1))}</span>`;
}
