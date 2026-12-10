/** Date/time formatting shared by every page. Dates come from the API in UTC (ISO 8601) and are shown in local time. */

export const pad = (n: number): string => String(n).padStart(2, '0');

/** Local calendar-day key, e.g. "2026-12-02". */
export function dayKey(date: Date): string {
    return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate());
}

/** "2026-12-02" -> local midnight on that day, or null. */
export function parseDayKey(key: string | null | undefined): Date | null {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key || '');
    return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
}

/** ISO string from the API -> value for <input type="datetime-local"> (local time). */
export function toLocalInput(iso: string | Date): string {
    const d = new Date(iso);
    return dayKey(d) + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes());
}

/** <input type="datetime-local"> value -> ISO string in UTC for the API (null when empty). */
export function fromLocalInput(value: string): string | null {
    return value ? new Date(value).toISOString() : null;
}

/** "9:00 AM" (or "09:00" where the 24-hour clock is used). */
export function fmtTime(iso: string | Date, locale?: string): string {
    return new Date(iso).toLocaleTimeString(locale ?? [], { hour: 'numeric', minute: '2-digit' });
}

/** A short time for tight spaces: "9a", "9:30p" on a 12-hour clock, "09:00" on a 24-hour one. */
export function fmtShortTime(iso: string | Date, locale?: string): string {
    const parts = new Intl.DateTimeFormat(locale ?? [], { hour: 'numeric', minute: '2-digit' }).formatToParts(new Date(iso));
    const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
    const period = get('dayPeriod');
    if (!period) return get('hour') + ':' + get('minute');
    return get('hour') + (get('minute') === '00' ? '' : ':' + get('minute')) + period.charAt(0).toLowerCase();
}

/** A due date as people say it: "Today · 2 PM", "Mon, Dec 7 · 9:30 AM". */
export function fmtDue(iso: string | Date, locale?: string, today: Date = new Date()): string {
    const date = new Date(iso);
    const parts = new Intl.DateTimeFormat(locale ?? [], { hour: 'numeric', minute: '2-digit' }).formatToParts(date);
    const time = parts.some((p) => p.type === 'dayPeriod') && date.getMinutes() === 0
        ? parts.filter((p) => p.type !== 'minute' && !(p.type === 'literal' && p.value === ':')).map((p) => p.value).join('')
        : fmtTime(date, locale);
    const day = dayLabel(date, today, locale);
    return day + ' · ' + time;
}

export function fmtDay(iso: string | Date): string {
    return new Date(iso).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' });
}

export function fmtDateTime(iso: string | Date): string {
    return fmtDay(iso) + ', ' + fmtTime(iso);
}

/** "just now", "5 min ago", "3 h ago", "yesterday", "4 Dec". */
export function fmtRelative(iso: string, now: number = Date.now()): string {
    const diff = (now - new Date(iso).getTime()) / 1000;
    if (diff < 60) return 'just now';
    if (diff < 3600) return Math.floor(diff / 60) + ' min ago';
    if (diff < 86400) return Math.floor(diff / 3600) + ' h ago';
    if (diff < 172800) return 'yesterday';
    return new Date(iso).toLocaleDateString([], { day: 'numeric', month: 'short' });
}

/** "Today", "Tomorrow", "Yesterday" or "Fri, 4 Dec" for a Date. */
export function dayLabel(date: Date, today: Date = new Date(), locale?: string): string {
    const key = dayKey(date);
    const offset = (d: number) => dayKey(new Date(today.getFullYear(), today.getMonth(), today.getDate() + d));
    if (key === offset(0)) return 'Today';
    if (key === offset(1)) return 'Tomorrow';
    if (key === offset(-1)) return 'Yesterday';
    return date.toLocaleDateString(locale ?? [], { weekday: 'short', day: 'numeric', month: 'short' });
}

/** Words in a page's Markdown, not counting formatting marks, link addresses or code-fence lines. */
export function countWords(markdown: string): number {
    const text = markdown
        .replace(/^```.*$/gm, ' ')                 // code fence lines
        .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1') // [text](url) -> text
        .replace(/^\s*(?:[-*+]|\d+\.)\s+\[[ xX]\]\s+/gm, ' ') // to-do boxes
        .replace(/[#>*_`~|]+/g, ' ')               // other marks
        .replace(/(^|\s)[-–—]+(?=\s|$)/g, ' ');   // dashes on their own (list markers, rules), not in words
    return (text.match(/[\p{L}\p{N}][\p{L}\p{N}'’.-]*/gu) ?? []).length;
}

/** Minutes to read, at about 220 words a minute (at least 1 for any text). */
export const readingMinutes = (words: number): number => (words ? Math.max(1, Math.round(words / 220)) : 0);

/** Stable soft colour for an event, so every occurrence of a series looks the same. */
/** The app's palette (CSS classes c-<name>); events may be given one of these. */
export const COLORS = ['blue', 'purple', 'green', 'orange', 'pink', 'teal', 'brown', 'red'];
export function colorFor(id: number): string {
    return COLORS[Math.abs(Number(id) || 0) % COLORS.length];
}

/** An event's colour: the one picked for it, else one chosen from its id. */
export function eventColor(event: { event_id?: number; id?: number; color?: string | null }): string {
    return event.color && COLORS.includes(event.color) ? event.color : colorFor(event.event_id ?? event.id ?? 0);
}

export const capitalize = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);
