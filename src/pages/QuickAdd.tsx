/** The small "add an event here" box: type a name, press Enter. "More options" opens the full dialog. */
import { useState, type FormEvent } from 'react';
import { api } from '../lib/api';
import { fmtTime } from '../lib/format';
import { Clock } from '../components/icons';

interface Props {
    start: Date;
    end: Date;
    onSaved: () => void;
    onMore: (title: string) => void;
}

export function QuickAdd({ start, end, onSaved, onMore }: Props) {
    const [title, setTitle] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');

    async function save(event: FormEvent) {
        event.preventDefault();
        if (!title.trim()) return;
        setBusy(true);
        setError('');
        try {
            await api.post('/events', { title: title.trim(), starts_at: start.toISOString(), ends_at: end.toISOString(), recurrence: 'none' });
            onSaved();
        } catch (failure) {
            setError((failure as Error).message);
            setBusy(false);
        }
    }

    const day = start.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' });
    return (
        <form className="qadd-add" onSubmit={save} autoComplete="off">
            <input className="qadd-title" type="text" maxLength={150} placeholder="Add a title" aria-label="Event title"
                autoFocus value={title} onChange={(e) => setTitle(e.target.value)} />
            <div className="qadd-when"><Clock /> {day} · {fmtTime(start)} – {fmtTime(end)}</div>
            {error && <p className="error small" role="alert">{error}</p>}
            <div className="qadd-foot">
                <button type="button" className="btn ghost small" onClick={() => onMore(title)}>More options</button>
                <button type="submit" className="btn primary small" disabled={busy || !title.trim()}>Save</button>
            </div>
        </form>
    );
}
