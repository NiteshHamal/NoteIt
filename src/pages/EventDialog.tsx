/** Create or edit an event: title, start/end, repeat rule and description. Moving the start keeps the event's length. */
import { useState, type FormEvent } from 'react';
import { Dialog } from '../components/Dialog';
import { api } from '../lib/api';
import { COLORS, capitalize, colorFor, fromLocalInput, toLocalInput } from '../lib/format';
import type { CalendarEvent, Recurrence } from '../lib/types';
import { Bell, CalendarIcon, Check, Clock, MapPin, Palette, Repeat, Sun, Timer, X } from '../components/icons';

/** `event` is set when editing; a new event starts from `start` / `end`. */
export interface EventDraft {
    event: CalendarEvent | null;
    start?: Date;
    end?: Date;
    /** Start a new event as a copy of this one (Duplicate). */
    copy?: CalendarEvent;
    /** Title typed in the quick-add box before asking for more options. */
    title?: string;
    /** Start as an all-day event (from the all-day row). */
    allDay?: boolean;
}

/** All-day dates (last day inclusive) to the stored range: local midnight to the midnight after the last day. */
function allDayRange(first: string, last: string): { starts_at: string | null; ends_at: string | null } {
    if (!first) return { starts_at: null, ends_at: null };
    const start = new Date(first + 'T00:00');
    const end = new Date((last && last >= first ? last : first) + 'T00:00');
    end.setDate(end.getDate() + 1);
    return { starts_at: start.toISOString(), ends_at: end.toISOString() };
}

/** The reminder choices the API accepts (minutes before the start). */
const REMINDERS: [string, string][] = [
    ['', 'No reminder'], ['0', 'When it starts'], ['5', '5 minutes before'], ['10', '10 minutes before'], ['15', '15 minutes before'],
    ['30', '30 minutes before'], ['60', '1 hour before'], ['120', '2 hours before'], ['1440', '1 day before'],
];

const UNITS: Record<Recurrence, string> = { none: '', daily: 'day(s)', weekly: 'week(s)', monthly: 'month(s)' };

interface Form {
    title: string;
    start: string;
    end: string;
    recurrence: Recurrence;
    interval: number;
    until: string;
    description: string;
    color: string | null;
    allDay: boolean;
    location: string;
    reminder: string; // '' for none, else minutes
}

const dateOnly = (value: string) => value.slice(0, 10);
/** The day before (an all-day event's end is exclusive, the form shows the last day). */
const dayBefore = (iso: string) => {
    const d = new Date(iso);
    d.setDate(d.getDate() - 1);
    return toLocalInput(d).slice(0, 10);
};

function formFor(draft: EventDraft): Form {
    const e = draft.event ?? draft.copy ?? null;
    if (e?.all_day || (!e && draft.allDay)) {
        const start = e ? toLocalInput(e.starts_at).slice(0, 10) : draft.start ? toLocalInput(draft.start).slice(0, 10) : '';
        return {
            title: e?.title ?? draft.title ?? '',
            start,
            end: e ? dayBefore(e.ends_at) : start,
            recurrence: e?.recurrence ?? 'none',
            interval: e?.recurrence_interval ?? 1,
            until: e?.recurrence_until ? e.recurrence_until.slice(0, 10) : '',
            description: e?.description ?? '',
            color: e?.color ?? null,
            allDay: true,
            location: e?.location ?? '',
            reminder: e?.reminder_minutes != null ? String(e.reminder_minutes) : '',
        };
    }
    return {
        title: e?.title ?? draft.title ?? '',
        start: e ? toLocalInput(e.starts_at) : draft.start ? toLocalInput(draft.start) : '',
        end: e ? toLocalInput(e.ends_at) : draft.end ? toLocalInput(draft.end) : '',
        recurrence: e?.recurrence ?? 'none',
        interval: e?.recurrence_interval ?? 1,
        until: e?.recurrence_until ? e.recurrence_until.slice(0, 10) : '',
        description: e?.description ?? '',
        color: e?.color ?? null,
        allDay: false,
        location: e?.location ?? '',
        reminder: e?.reminder_minutes != null ? String(e.reminder_minutes) : '',
    };
}

interface Props {
    draft: EventDraft | null;
    onClose: () => void;
    onSaved: (created: boolean) => void;
    onDelete: (event: CalendarEvent) => void;
}

export function EventDialog({ draft, onClose, onSaved, onDelete }: Props) {
    return (
        <Dialog open={!!draft} onClose={onClose} className="modal" labelledBy="event-title">
            {draft && <EventForm key={draft.event?.id ?? (draft.copy ? 'copy' + draft.copy.id : 'new')} draft={draft} onClose={onClose} onSaved={onSaved} onDelete={onDelete} />}
        </Dialog>
    );
}

/** Starts from the draft's values each time the dialog opens. */
function EventForm({ draft, onClose, onSaved, onDelete }: Props & { draft: EventDraft }) {
    const [form, setForm] = useState<Form>(() => formFor(draft));
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const editing = draft.event;

    const set = <K extends keyof Form>(key: K, value: Form[K]) => setForm((f) => ({ ...f, [key]: value }));

    /** Switching all-day on keeps the dates; switching it off gives 9–10 AM on the first day. */
    function toggleAllDay(on: boolean) {
        setForm((f) => {
            if (on) {
                const start = dateOnly(f.start);
                const end = f.end ? dateOnly(f.end) : start;
                return { ...f, allDay: true, start, end: end < start ? start : end };
            }
            const day = dateOnly(f.start);
            return { ...f, allDay: false, start: day ? day + 'T09:00' : '', end: day ? day + 'T10:00' : '' };
        });
    }

    function changeStart(value: string) {
        setForm((f) => {
            if (f.allDay) {
                // keep the number of days
                const days = f.start && f.end ? (new Date(f.end + 'T00:00').getTime() - new Date(f.start + 'T00:00').getTime()) / 86400000 : 0;
                const end = new Date(value + 'T00:00');
                end.setDate(end.getDate() + Math.max(0, Math.round(days)));
                return { ...f, start: value, end: value ? toLocalInput(end).slice(0, 10) : f.end };
            }
            const length = f.start && f.end ? new Date(f.end).getTime() - new Date(f.start).getTime() : 0;
            const end = value && length > 0 ? toLocalInput(new Date(new Date(value).getTime() + length)) : f.end;
            return { ...f, start: value, end };
        });
    }

    async function submit(event: FormEvent) {
        event.preventDefault();
        setError('');
        setBusy(true);
        const payload = {
            title: form.title.trim(),
            description: form.description.trim() || null,
            color: form.color,
            ...(form.allDay ? allDayRange(form.start, form.end) : { starts_at: fromLocalInput(form.start), ends_at: fromLocalInput(form.end) }),
            all_day: form.allDay,
            location: form.location.trim() || null,
            reminder_minutes: form.reminder === '' ? null : Number(form.reminder),
            recurrence: form.recurrence,
            recurrence_interval: Number(form.interval) || 1,
            recurrence_until: form.recurrence === 'none' ? null : (form.until || null),
        };
        // asking needs a click, and this is one: let reminders show even when NoteIt is in the background
        if (form.reminder !== '' && 'Notification' in window && Notification.permission === 'default') {
            Notification.requestPermission().catch(() => {});
        }
        try {
            if (editing) await api.patch('/events/' + editing.id, payload);
            else await api.post('/events', payload);
            onSaved(!editing);
        } catch (failure) {
            setError((failure as Error).message);
        } finally {
            setBusy(false);
        }
    }

    return (
        <form autoComplete="off" onSubmit={submit}>
            <div className="modal-head">
                <span className="muted small">{editing ? 'Edit event' : draft.copy ? 'Duplicate event' : 'New event'}</span>
                <button type="button" className="icon-btn" aria-label="Close" onClick={onClose}><X /></button>
            </div>

            <input id="event-title" className="modal-title" type="text" maxLength={150} required placeholder="Event name" aria-label="Title"
                autoFocus={!editing} value={form.title} onChange={(e) => set('title', e.target.value)} />

            <div className="props">
                <label className="prop"><span className="prop-name"><Sun /> All day</span>
                    <span className="inline-field"><input type="checkbox" className="allday-check" checked={form.allDay} onChange={(e) => toggleAllDay(e.target.checked)} /></span>
                </label>
                <label className="prop"><span className="prop-name"><Clock /> Starts</span>
                    <input key={form.allDay ? 'd1' : 't1'} type={form.allDay ? 'date' : 'datetime-local'} required value={form.start} onChange={(e) => changeStart(e.target.value)} />
                </label>
                <label className="prop"><span className="prop-name"><Timer /> Ends</span>
                    <input key={form.allDay ? 'd2' : 't2'} type={form.allDay ? 'date' : 'datetime-local'} required min={form.allDay ? form.start : undefined}
                        value={form.end} onChange={(e) => set('end', e.target.value)} />
                </label>
                <div className="prop"><span className="prop-name" id="event-colour"><Palette /> Colour</span>
                    <span className="swatches" role="radiogroup" aria-labelledby="event-colour">
                        <button type="button" role="radio" aria-checked={form.color === null} title="Automatic"
                            className={`swatch auto c-${colorFor(editing?.id ?? 0)}`} onClick={() => set('color', null)}>
                            {form.color === null && <Check />}<span className="sr-only">Automatic</span>
                        </button>
                        {COLORS.map((c) => (
                            <button key={c} type="button" role="radio" aria-checked={form.color === c} title={capitalize(c)}
                                className={`swatch c-${c}`} onClick={() => set('color', c)}>
                                {form.color === c && <Check />}<span className="sr-only">{capitalize(c)}</span>
                            </button>
                        ))}
                    </span>
                </div>
                <label className="prop"><span className="prop-name"><MapPin /> Location</span>
                    <input type="text" maxLength={200} placeholder="Add a place" value={form.location} onChange={(e) => set('location', e.target.value)} />
                </label>
                <label className="prop"><span className="prop-name"><Bell /> Reminder</span>
                    <select value={form.reminder} onChange={(e) => set('reminder', e.target.value)}>
                        {REMINDERS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                    </select>
                </label>
                <label className="prop"><span className="prop-name"><Repeat /> Repeats</span>
                    <select value={form.recurrence} onChange={(e) => set('recurrence', e.target.value as Recurrence)}>
                        <option value="none">Does not repeat</option>
                        <option value="daily">Daily</option>
                        <option value="weekly">Weekly</option>
                        <option value="monthly">Monthly</option>
                    </select>
                </label>
                {form.recurrence !== 'none' && (
                    <div>
                        <label className="prop"><span className="prop-name"><Repeat /> Every</span>
                            <span className="inline-field">
                                <input type="number" min={1} max={52} value={form.interval} onChange={(e) => set('interval', Number(e.target.value))} />
                                {' '}<span className="muted">{UNITS[form.recurrence]}</span>
                            </span>
                        </label>
                        <label className="prop"><span className="prop-name"><CalendarIcon /> Until</span>
                            <input type="date" value={form.until} onChange={(e) => set('until', e.target.value)} />
                        </label>
                    </div>
                )}
            </div>

            <textarea rows={3} maxLength={2000} placeholder="Add a description…" aria-label="Description"
                value={form.description} onChange={(e) => set('description', e.target.value)} />

            {editing && editing.recurrence !== 'none' && <p className="muted small">↻ Changes apply to every event in this series.</p>}
            {error && <p className="error" role="alert">{error}</p>}

            <div className="modal-foot">
                {editing && <button type="button" className="btn danger small" onClick={() => onDelete(editing)}>Delete</button>}
                <span className="grow" />
                <button type="button" className="btn small" onClick={onClose}>Cancel</button>
                <button type="submit" className="btn primary small" disabled={busy}>Save</button>
            </div>
        </form>
    );
}
