/**
 * Event reminders while NoteIt is open (any page): a little before an event with a reminder starts, a toast
 * (with Open) appears, plus a system notification when the browser allows it. Each one fires once per device.
 */
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { useUi } from '../context/UiContext';
import { api, qs } from '../lib/api';
import type { CalendarWindow, Item, Occurrence } from '../lib/types';

const SENT_KEY = 'noteit.remindersSent';
/** Calendar.tsx sends this after any change, so new or edited reminders are picked up at once. */
export const CALENDAR_CHANGED = 'noteit:calendar-changed';

function readSent(): Record<string, number> {
    try { return JSON.parse(localStorage.getItem(SENT_KEY) ?? '{}') as Record<string, number>; } catch { return {}; }
}

function inWords(minutes: number): string {
    if (minutes <= 0) return 'now';
    if (minutes < 60) return `in ${minutes} min`;
    if (minutes < 24 * 60) return `in ${Math.round(minutes / 60)} h`;
    return 'tomorrow';
}

export function EventReminders() {
    const { toast } = useUi();
    const navigate = useNavigate();
    const [items, setItems] = useState<Occurrence[]>([]);
    const [reloads, setReloads] = useState(0);

    // what is coming up in the next day (refreshed every 5 minutes and after calendar changes)
    useEffect(() => {
        let cancelled = false;
        const from = new Date(Date.now() - 60 * 60 * 1000);
        const to = new Date(Date.now() + 26 * 60 * 60 * 1000);
        api.get<Item<CalendarWindow>>('/calendar' + qs({ from: from.toISOString(), to: to.toISOString() }))
            .then((response) => { if (!cancelled) setItems(response.data.events.filter((o) => o.reminder_minutes != null)); })
            .catch(() => { /* offline: keep the last list */ });
        return () => { cancelled = true; };
    }, [reloads]);

    useEffect(() => {
        const again = () => setReloads((n) => n + 1);
        const timer = window.setInterval(again, 5 * 60 * 1000);
        window.addEventListener(CALENDAR_CHANGED, again);
        return () => { window.clearInterval(timer); window.removeEventListener(CALENDAR_CHANGED, again); };
    }, []);

    useEffect(() => {
        const check = () => {
            const now = Date.now();
            const sent = readSent();
            let changed = false;
            for (const o of items) {
                const start = new Date(o.start).getTime();
                const key = o.event_id + '|' + o.start;
                if (sent[key] || now < start - o.reminder_minutes! * 60000 || now > start + 2 * 60000) continue;
                sent[key] = now;
                changed = true;
                const text = `${o.title} starts ${inWords(Math.round((start - now) / 60000))}${o.location ? ' · ' + o.location : ''}`;
                const open = () => navigate('/calendar?event=' + o.event_id);
                toast('⏰ ' + text, { label: 'Open', onClick: open }, 15000);
                if ('Notification' in window && Notification.permission === 'granted' && document.visibilityState !== 'visible') {
                    const note = new Notification(o.title, { body: text, tag: key, icon: '/icons/icon-192.png' });
                    note.onclick = () => { window.focus(); open(); note.close(); };
                }
            }
            // forget reminders older than two days
            for (const [key, at] of Object.entries(sent)) if (now - at > 2 * 86400000) { delete sent[key]; changed = true; }
            if (changed) try { localStorage.setItem(SENT_KEY, JSON.stringify(sent)); } catch { /* private mode */ }
        };
        check();
        const timer = window.setInterval(check, 20 * 1000);
        return () => window.clearInterval(timer);
    }, [items, toast, navigate]);

    return null;
}
