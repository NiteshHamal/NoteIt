/**
 * Dashboard, built around today: overdue and today's to-dos and events first, then the next few days,
 * then recently edited pages. To-dos can be ticked off or added right here.
 */
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link } from 'react-router';
import { PriorityPill, SkeletonRows, TodoMark } from '../components/Bits';
import { useUser } from '../context/AuthContext';
import { useUi } from '../context/UiContext';
import { api, qs } from '../lib/api';
import { colorFor, dayKey, eventColor, dayLabel, fmtDay, fmtRelative, fmtTime } from '../lib/format';
import { useShortcuts } from '../lib/shortcuts';
import type { CalendarWindow, Item, Note, Occurrence, Page, Todo } from '../lib/types';
import { useDocumentTitle } from '../lib/useDocumentTitle';
import { AlarmClock, CalendarDays, FileText, History, Plus, SquareCheckBig, Sun, TriangleAlert } from '../components/icons';

const DAY_MS = 24 * 60 * 60 * 1000;

interface DashboardData {
    calendar: CalendarWindow;
    notes: Note[];
    noteCount: number;
    /** When it was loaded: "now" for deciding what is still to come today. */
    loadedAt: number;
}

function greeting(name: string): string {
    const hour = new Date().getHours();
    const part = hour < 5 ? 'Good night' : hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
    return part + ', ' + name;
}

export function Dashboard() {
    useDocumentTitle('Dashboard');
    const user = useUser();
    const { toast } = useUi();
    const [data, setData] = useState<DashboardData | null>(null);
    const [todos, setTodos] = useState<Todo[] | null>(null);
    const [error, setError] = useState('');
    const [completing, setCompleting] = useState<Set<number>>(new Set());
    const [newTitle, setNewTitle] = useState('');
    const quickInput = useRef<HTMLInputElement>(null);
    const firstName = user.name.split(' ')[0];

    useShortcuts([{ keys: 'n', label: 'New to-do', run: () => quickInput.current?.focus(), group: 'Dashboard' }]);

    useEffect(() => {
        // from the start of this hour, so the request (and its offline copy) stays the same for a while
        const from = new Date();
        from.setMinutes(0, 0, 0);
        const to = new Date(from.getTime() + 7 * DAY_MS);
        let cancelled = false;

        Promise.all([
            api.get<Item<CalendarWindow>>('/calendar' + qs({ from: from.toISOString(), to: to.toISOString() })),
            api.get<Page<Todo>>('/todos' + qs({ status: 'open', per_page: 500 })),
            api.get<Page<Note>>('/notes' + qs({ per_page: 500 })),
        ]).then(([calendar, openTodos, notes]) => {
            if (cancelled) return;
            setData({ calendar: calendar.data, notes: notes.data, noteCount: notes.meta.total, loadedAt: Date.now() });
            setTodos(openTodos.data);
        }).catch((failure: Error) => {
            if (!cancelled) setError(failure.message);
        });
        return () => { cancelled = true; };
    }, []);

    async function complete(todo: Todo) {
        setCompleting((set) => new Set(set).add(todo.id));
        try {
            await api.patch('/todos/' + todo.id, { is_done: true });
            toast('Done ✓');
            window.setTimeout(() => setTodos((list) => list && list.filter((t) => t.id !== todo.id)), 450);
        } catch (failure) {
            setCompleting((set) => { const next = new Set(set); next.delete(todo.id); return next; });
            toast((failure as Error).message);
        }
    }

    async function addTodo(event: FormEvent) {
        event.preventDefault();
        const title = newTitle.trim();
        if (!title) return;
        try {
            const response = await api.post<Item<Todo>>('/todos', { title });
            setNewTitle('');
            setTodos((list) => [response.data, ...(list ?? [])]);
        } catch (failure) {
            toast((failure as Error).message);
        }
    }

    const stat = (value: number | undefined) => error ? '–' : value === undefined ? <span className="sk num" /> : value;
    const conflicts = data?.calendar.conflicts ?? [];

    return (
        <>
            <header className="page-head">
                <div className="page-head-text">
                    <h1>{greeting(firstName)}</h1>
                    <p className="page-sub">{new Date().toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</p>
                </div>
            </header>

            {conflicts.length > 0 && (
                <div className="callout warn">
                    <span className="callout-icon"><TriangleAlert /></span>
                    <div>
                        <strong>{conflicts.length} clash{conflicts.length === 1 ? '' : 'es'} this week.</strong>{' '}
                        {conflicts[0].first.title} overlaps {conflicts[0].second.title} on {fmtDay(conflicts[0].first.start)}.{' '}
                        <Link to={'/calendar?date=' + dayKey(new Date(conflicts[0].first.start))}>Review in calendar →</Link>
                    </div>
                </div>
            )}

            <section className="stat-row" aria-label="Summary">
                <Link className="stat-tile" to="/notes"><span className="stat-icon"><FileText /></span><span className="stat-num">{stat(data?.noteCount)}</span><span className="stat-label">Pages</span></Link>
                <Link className="stat-tile" to="/todos"><span className="stat-icon"><SquareCheckBig /></span><span className="stat-num">{stat(todos?.length)}</span><span className="stat-label">Open to-dos</span></Link>
                <Link className="stat-tile" to="/todos?status=overdue"><span className="stat-icon overdue"><AlarmClock /></span><span className="stat-num">{stat(todos?.filter((t) => t.is_overdue).length)}</span><span className="stat-label">Overdue</span></Link>
                <Link className="stat-tile" to="/calendar"><span className="stat-icon"><CalendarDays /></span><span className="stat-num">{stat(data?.calendar.events.length)}</span><span className="stat-label">Events in the next 7 days</span></Link>
            </section>

            <div className="dash-cols">
                <section className="dash-section">
                    <h2 className="section-h"><span><Sun /> Today</span><Link to="/todos">All to-dos</Link></h2>
                    <div aria-busy={(!data || !todos) && !error}>
                        {error ? <p className="error">{error}</p>
                            : !data || !todos ? <SkeletonRows widths={['65%', '80%', '50%']} />
                            : <Today now={data.loadedAt} events={data.calendar.events} todos={todos} completing={completing} onComplete={complete} />}
                    </div>
                    <form className="quick-add" autoComplete="off" onSubmit={addTodo}>
                        <span className="quick-plus"><Plus /></span>
                        <input ref={quickInput} type="text" maxLength={150} placeholder="Add a to-do and press Enter" aria-label="New to-do"
                            value={newTitle} onChange={(e) => setNewTitle(e.target.value)} />
                    </form>
                </section>

                <section className="dash-section">
                    <h2 className="section-h"><span><CalendarDays /> Coming up</span><Link to="/calendar">Open calendar</Link></h2>
                    <div className="agenda" aria-busy={!data && !error}>
                        {error ? null
                            : !data || !todos ? <SkeletonRows widths={['70%', '55%', '65%', '45%']} />
                            : <Agenda now={data.loadedAt} calendar={data.calendar} todos={todos} />}
                    </div>
                </section>
            </div>

            <section className="dash-section">
                <h2 className="section-h"><span><History /> Jump back in</span><Link to="/notes">All pages</Link></h2>
                <div className="card-row">
                    {!data && !error && [0, 1, 2, 3, 4].map((i) => <div key={i} className="skeleton-card" />)}
                    {data && <RecentPages notes={data.notes} />}
                </div>
            </section>
        </>
    );
}

const isToday = (iso: string) => dayKey(new Date(iso)) === dayKey(new Date());

interface TodayProps {
    now: number;
    events: Occurrence[];
    todos: Todo[];
    completing: Set<number>;
    onComplete: (todo: Todo) => void;
}

/** What needs doing now: overdue to-dos, then the rest of today in time order, then a few to-dos with no date. */
function Today({ now, events, todos, completing, onComplete }: TodayProps) {
    const overdue = todos.filter((t) => t.is_overdue);
    const later: AgendaItem[] = [
        ...events.filter((e) => isToday(e.start) && new Date(e.end).getTime() > now).map((event) => ({ type: 'event' as const, when: event.start, event })),
        ...todos.filter((t) => !t.is_overdue && t.due_at && isToday(t.due_at)).map((todo) => ({ type: 'todo' as const, when: todo.due_at!, todo })),
    ].sort((a, b) => new Date(a.when).getTime() - new Date(b.when).getTime());
    const undated = todos.filter((t) => !t.due_at);

    const check = (t: Todo, meta: ReactNode) => (
        <li key={'t' + t.id} className={'check-item' + (completing.has(t.id) ? ' completing' : '')}>
            <input type="checkbox" aria-label={`Mark ${t.title} as done`} checked={completing.has(t.id)}
                disabled={completing.has(t.id)} onChange={() => onComplete(t)} />
            <Link className="check-title" to={'/todos?open=' + t.id}>{t.title}</Link>
            {meta}
            <PriorityPill priority={t.priority} />
        </li>
    );

    return (
        <>
            {overdue.length > 0 && (
                <>
                    <h3 className="sub-h overdue">Overdue <span className="count">{overdue.length}</span></h3>
                    <ul className="check-list">
                        {overdue.map((t) => check(t, <span className="due overdue">{dayLabel(new Date(t.due_at!))}</span>))}
                    </ul>
                </>
            )}

            <h3 className="sub-h">Rest of today</h3>
            <ul className="check-list">
                {!later.length && <li className="empty-note">Nothing else scheduled today.</li>}
                {later.map((item) => item.type === 'event' ? (
                    <li key={'e' + item.event.event_id + item.event.start}>
                        <Link to={'/calendar?date=' + dayKey(new Date(item.when))} className="check-item today-event">
                            <span className={'dot c-' + eventColor(item.event)} />
                            <span className="check-title">{item.event.title}{item.event.is_recurring && <> <span className="muted">↻</span></>}</span>
                            <span className="due">{item.event.all_day ? 'All day' : fmtTime(item.event.start)}</span>
                        </Link>
                    </li>
                ) : check(item.todo, <span className="due">{fmtTime(item.when)}</span>))}
            </ul>

            {undated.length > 0 && (
                <>
                    <h3 className="sub-h">No date</h3>
                    <ul className="check-list">
                        {undated.slice(0, 3).map((t) => check(t, null))}
                        {undated.length > 3 && <li className="more-link"><Link to="/todos">+ {undated.length - 3} more</Link></li>}
                    </ul>
                </>
            )}
        </>
    );
}

function RecentPages({ notes }: { notes: Note[] }) {
    const recent = [...notes].sort((a, b) => (b.updated_at || '').localeCompare(a.updated_at || '')).slice(0, 5);
    if (!recent.length) {
        return (
            <Link className="page-card empty" to="/notes?new=1">
                <span className="page-card-icon"><Plus /></span><span className="page-card-title">Create your first page</span>
            </Link>
        );
    }
    return (
        <>
            {recent.map((n) => (
                <Link key={n.id} className="page-card" to={'/notes/' + n.id}>
                    <span className={'page-card-top ' + (n.cover ? 'cover-' + n.cover : 'c-' + colorFor(n.id))} />
                    <span className="page-card-icon">{n.icon || '📄'}</span>
                    <span className="page-card-title">{n.title || 'Untitled'}</span>
                    <span className="page-card-meta">{n.is_pinned ? '★ · ' : ''}{fmtRelative(n.updated_at)}</span>
                </Link>
            ))}
        </>
    );
}

type AgendaItem = { type: 'event'; when: string; event: Occurrence } | { type: 'todo'; when: string; todo: Todo };

/** The next few days (after today). A repeating event is listed once, at its next occurrence. */
function Agenda({ now, calendar, todos }: { now: number; calendar: CalendarWindow; todos: Todo[] }) {
    const today = dayKey(new Date());
    const after = (iso: string) => dayKey(new Date(iso)) > today;
    const seen = new Set(calendar.events.filter((e) => e.is_recurring && isToday(e.start)).map((e) => e.event_id));
    let repeats = 0;
    const events = [...calendar.events]
        .sort((a, b) => new Date(a.start).getTime() - new Date(b.start).getTime())
        .filter((e) => {
            if (!after(e.start)) return false;
            if (!e.is_recurring) return true;
            if (seen.has(e.event_id)) { repeats++; return false; }
            seen.add(e.event_id);
            return true;
        });
    const until = now + 7 * DAY_MS;
    const clashKeys = new Set(calendar.conflicts.flatMap((c) => [c.first, c.second].map((o) => o.event_id + '|' + o.start)));
    const items: AgendaItem[] = [
        ...events.map((event) => ({ type: 'event' as const, when: event.start, event })),
        ...todos.filter((t) => t.due_at && !t.is_overdue && after(t.due_at) && new Date(t.due_at).getTime() < until)
            .map((todo) => ({ type: 'todo' as const, when: todo.due_at!, todo })),
    ].sort((a, b) => new Date(a.when).getTime() - new Date(b.when).getTime());

    if (!items.length) return <div className="empty-note">🌤️ Nothing scheduled for the next few days.</div>;

    const groups = new Map<string, AgendaItem[]>();
    items.forEach((item) => {
        const key = dayKey(new Date(item.when));
        groups.set(key, [...(groups.get(key) ?? []), item]);
    });

    return (
        <>
            {[...groups.entries()].map(([key, list]) => (
                <div key={key} className="agenda-day">
                    <div className="agenda-date">{dayLabel(new Date(list[0].when))}</div>
                    <ul>
                        {list.map((item) => item.type === 'event' ? (
                            <li key={'e' + item.event.event_id + item.event.start}>
                                <Link to={`/calendar?date=${key}`} className="agenda-item">
                                    <span className={'dot c-' + eventColor(item.event)} />
                                    <span className="agenda-time">{item.event.all_day ? 'All day' : fmtTime(item.event.start)}</span>
                                    <span className="agenda-title">{item.event.title}{item.event.is_recurring && <> <span className="muted" title="Repeats">↻</span></>}</span>
                                    {clashKeys.has(item.event.event_id + '|' + item.event.start) && <span className="pill p-high" title="Overlaps another event">Clash</span>}
                                </Link>
                            </li>
                        ) : (
                            <li key={'t' + item.todo.id}>
                                <Link to={'/todos?open=' + item.todo.id} className="agenda-item">
                                    <TodoMark />
                                    <span className="agenda-time">{fmtTime(item.when)}</span>
                                    <span className="agenda-title">{item.todo.title}</span>
                                    <PriorityPill priority={item.todo.priority} />
                                </Link>
                            </li>
                        ))}
                    </ul>
                </div>
            ))}
            {repeats > 0 && <p className="agenda-foot muted small">Repeating events are listed once · <Link to="/calendar">open the calendar</Link></p>}
        </>
    );
}
