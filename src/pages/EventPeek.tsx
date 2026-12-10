/**
 * A quick look at one event: when it is, how it repeats, what it clashes with and its description, with
 * Edit / Duplicate / Delete. Shown in a small card next to the event (month and week) or beside the list.
 */
import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { eventColor, fmtTime } from '../lib/format';
import type { CalendarEvent, Item, Occurrence } from '../lib/types';
import { AlignLeft, Bell, Clock, Copy, MapPin, PenLine, Repeat, Trash2, TriangleAlert, X } from '../components/icons';

const UNIT: Record<string, [string, string]> = { daily: ['day', 'Daily'], weekly: ['week', 'Weekly'], monthly: ['month', 'Monthly'] };

/** "Weekly", "Every 2 weeks until Mar 1" */
function repeatText(event: CalendarEvent): string {
    const unit = UNIT[event.recurrence];
    if (!unit) return '';
    const every = event.recurrence_interval > 1 ? `Every ${event.recurrence_interval} ${unit[0]}s` : unit[1];
    const until = event.recurrence_until
        ? ' until ' + new Date(event.recurrence_until + 'T00:00').toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })
        : '';
    return every + until;
}

/** "Thursday, December 10 · 2:00 PM – 3:00 PM" (both dates when it runs over midnight); all-day: "Dec 10 – 12 · All day" */
function whenText(start: string, end: string, allDay = false): string {
    const s = new Date(start);
    const e = new Date(end);
    const day = (d: Date) => d.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' });
    if (allDay) {
        const last = new Date(e.getFullYear(), e.getMonth(), e.getDate() - 1);
        const short = (d: Date) => d.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
        return (last.toDateString() === s.toDateString() ? day(s) : `${short(s)} – ${short(last)}`) + ' · All day';
    }
    const sameDay = s.toDateString() === e.toDateString() || (e.getTime() - s.getTime() <= 86400000 && e.getHours() === 0 && e.getMinutes() === 0);
    return sameDay ? `${day(s)} · ${fmtTime(s)} – ${fmtTime(e)}` : `${day(s)}, ${fmtTime(s)} – ${day(e)}, ${fmtTime(e)}`;
}

function reminderText(minutes: number): string {
    if (minutes === 0) return 'Reminder when it starts';
    if (minutes % 1440 === 0) return `Reminder ${minutes / 1440} day${minutes > 1440 ? 's' : ''} before`;
    if (minutes % 60 === 0) return `Reminder ${minutes / 60} hour${minutes > 60 ? 's' : ''} before`;
    return `Reminder ${minutes} minutes before`;
}

interface Props {
    occurrence: Occurrence;
    /** Titles of the events this one overlaps. */
    clashesWith: string[];
    onEdit: (event: CalendarEvent) => void;
    onDuplicate: (event: CalendarEvent) => void;
    onDelete: (event: CalendarEvent) => void;
    onClose?: () => void;
}

export function EventPeek({ occurrence: o, clashesWith, onEdit, onDuplicate, onDelete, onClose }: Props) {
    const [event, setEvent] = useState<CalendarEvent | null>(null);
    const [error, setError] = useState('');

    useEffect(() => {
        let cancelled = false;
        api.get<Item<CalendarEvent>>('/events/' + o.event_id)
            .then((response) => { if (!cancelled) setEvent(response.data); })
            .catch((failure: Error) => { if (!cancelled) setError(failure.message); });
        return () => { cancelled = true; };
    }, [o.event_id]);

    const act = (run: (event: CalendarEvent) => void) => () => { if (event) run(event); };

    return (
        <div className={`evpeek c-${eventColor(o)}`}>
            <div className="evpeek-actions">
                <button type="button" className="icon-btn" aria-label="Edit event" title="Edit" disabled={!event} onClick={act(onEdit)} autoFocus><PenLine /></button>
                <button type="button" className="icon-btn" aria-label="Duplicate event" title="Duplicate" disabled={!event} onClick={act(onDuplicate)}><Copy /></button>
                <button type="button" className="icon-btn" aria-label="Delete event" title="Delete" disabled={!event} onClick={act(onDelete)}><Trash2 /></button>
                {onClose && <button type="button" className="icon-btn" aria-label="Close" title="Close" onClick={onClose}><X /></button>}
            </div>
            <div className="evpeek-head">
                <span className="evpeek-swatch" aria-hidden="true" />
                <h2 className="evpeek-title">{o.title}</h2>
            </div>
            <div className="evpeek-row"><Clock /><span>{whenText(o.start, o.end, o.all_day)}</span></div>
            {event && event.recurrence !== 'none' && <div className="evpeek-row"><Repeat /><span>{repeatText(event)}</span></div>}
            {(event?.location ?? o.location) && (
                <div className="evpeek-row"><MapPin />
                    <a href={'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent((event?.location ?? o.location)!)} target="_blank" rel="noopener noreferrer"
                        title="Open in Maps">{event?.location ?? o.location}</a>
                </div>
            )}
            {event?.reminder_minutes != null && <div className="evpeek-row"><Bell /><span>{reminderText(event.reminder_minutes)}</span></div>}
            {clashesWith.length > 0 && (
                <div className="evpeek-row clash"><TriangleAlert /><span>Overlaps {clashesWith.join(', ')}</span></div>
            )}
            {event?.description && <div className="evpeek-row desc"><AlignLeft /><span>{event.description}</span></div>}
            {error && <p className="error small">{error}</p>}
        </div>
    );
}
