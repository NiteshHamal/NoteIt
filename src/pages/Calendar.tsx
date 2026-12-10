/**
 * Calendar: month, week and list views over GET /calendar (recurring events are expanded on the server).
 * Clashes are flagged on the events and listed in a banner. Events are created and edited in a dialog.
 * Drag an event to move it (month: to another day; week: to another day and time) or drag its bottom edge in
 * week view to change its length; a recurring event moves as a whole series, and Undo puts it back.
 * Drag a to-do (from the Unscheduled list or the calendar) onto a day, or a time in week view, to set its due date.
 * In week view, drag down an empty column to start a new event over that time range.
 * URL: ?date=2026-12-04 opens that date, ?event=<id> opens an event, ?new=1 starts a new one.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type DragEvent as ReactDragEvent, type TouchEvent as ReactTouchEvent, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useUi } from '../context/UiContext';
import { api, qs } from '../lib/api';
import { COLORS, capitalize, dayKey, eventColor, dayLabel, fmtDay, fmtShortTime, fmtTime, parseDayKey } from '../lib/format';
import { useShortcuts } from '../lib/shortcuts';
import type { CalendarEvent, CalendarWindow, Item, Occurrence, Page, Todo } from '../lib/types';
import { EventDialog, type EventDraft } from './EventDialog';
import { EventPeek } from './EventPeek';
import { QuickAdd } from './QuickAdd';
import { useDocumentTitle } from '../lib/useDocumentTitle';
import { CalendarPlus, Check, ChevronLeft, ChevronRight, CircleHelp, Pencil, EyeOff, Keyboard, MousePointerClick, Move, MoveVertical, Plus, Repeat, TriangleAlert } from '../components/icons';
import { TodoMark } from '../components/Bits';
import { Popover } from '../components/Popover';
import { CALENDAR_CHANGED } from '../components/EventReminders';

const MAX_PER_DAY = 3;
const HOUR_PX = 48;
const SNAP_MIN = 15;
const VIEW_KEY = 'noteit.calView';
const TIP_KEY = 'noteit.calTipSeen';
const REPEATS_KEY = 'noteit.calHideRepeats';
const HIDDEN_COLORS_KEY = 'noteit.calHiddenColors';
const COLOR_NAMES_KEY = 'noteit.calColorNames';

function readJson<T>(key: string, fallback: T): T {
    try { return JSON.parse(localStorage.getItem(key) ?? '') as T; } catch { return fallback; }
}
const VIEWS = ['month', 'week', 'day', 'agenda'] as const;
const VIEW_LABEL: Record<View, string> = { month: 'Month', week: 'Week', day: 'Day', agenda: 'List' };
/** What one step of ‹ › moves by, for labels. */
const PERIOD: Record<View, string> = { month: 'month', week: 'week', day: 'day', agenda: 'month' };
type View = typeof VIEWS[number];

const EMPTY: CalendarWindow = { events: [], todos: [], conflicts: [] };

// ---- dates ---------------------------------------------------------------------------------

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const addDays = (d: Date, days: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + days);
/** Monday on or before the date. */
const weekStart = (d: Date) => addDays(startOfDay(d), -((d.getDay() + 6) % 7));
const occKey = (o: Occurrence) => o.event_id + '|' + o.start;
/** All-day, or a day or longer: shown as a bar across its days (month) or in the all-day row (week / day). */
const isBar = (o: Occurrence) => !!o.all_day || new Date(o.end).getTime() - new Date(o.start).getTime() >= 86400000;
const ms = (iso: string) => new Date(iso).getTime();

/** Phones show three days instead of a squeezed week. */
const PHONE_DAYS = 3;

function rangeFor(view: View, focus: Date, phone = false): { from: Date; to: Date } {
    if (view === 'week' && phone) {
        const from = startOfDay(focus);
        return { from, to: addDays(from, PHONE_DAYS) };
    }
    if (view === 'day') {
        const from = startOfDay(focus);
        return { from, to: addDays(from, 1) };
    }
    if (view === 'week') {
        const from = weekStart(focus);
        return { from, to: addDays(from, 7) };
    }
    if (view === 'agenda') {
        return { from: new Date(focus.getFullYear(), focus.getMonth(), 1), to: new Date(focus.getFullYear(), focus.getMonth() + 1, 1) };
    }
    const from = weekStart(new Date(focus.getFullYear(), focus.getMonth(), 1));
    return { from, to: addDays(from, 42) };
}

/** Moving by whole days keeps the wall-clock time across daylight-saving changes. */
function shiftDays(iso: string, days: number): string {
    const d = new Date(iso);
    d.setDate(d.getDate() + days);
    return d.toISOString();
}

/** Drop the click the browser sends right after a pointerup (used when that pointerup ended a drag). */
function swallowNextClick(): void {
    const swallow = (event: MouseEvent) => {
        event.stopPropagation();
        event.preventDefault();
    };
    window.addEventListener('click', swallow, { capture: true, once: true });
    window.setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 0);
}

/** Something a popover can be placed next to: a point on the screen (where the user clicked). */
function pointAnchor(x: number, y: number): HTMLElement {
    return { getBoundingClientRect: () => new DOMRect(x, y, 0, 0), contains: () => false } as unknown as HTMLElement;
}

const shiftMs = (iso: string, by: number) => new Date(ms(iso) + by).toISOString();
const clock = (minutes: number) => fmtTime(new Date(2000, 0, 1, 0, minutes));

function useMediaQuery(query: string): boolean {
    const [matches, setMatches] = useState(() => window.matchMedia(query).matches);
    useEffect(() => {
        const list = window.matchMedia(query);
        const onChange = () => setMatches(list.matches);
        list.addEventListener('change', onChange);
        return () => list.removeEventListener('change', onChange);
    }, [query]);
    return matches;
}

/** Side-by-side columns for overlapping events within one day. */
interface Placed { o: Occurrence; top: number; height: number; col: number; cols: number }
function layoutDay(items: Omit<Placed, 'col' | 'cols'>[]): Placed[] {
    const placed = items.map((i) => ({ ...i, col: 0, cols: 1 })).sort((a, b) => a.top - b.top || b.height - a.height);
    let cluster: Placed[] = [];
    let clusterEnd = -1;
    const finish = () => {
        const cols = Math.max(...cluster.map((i) => i.col)) + 1;
        cluster.forEach((i) => { i.cols = cols; });
        cluster = [];
    };
    placed.forEach((item) => {
        if (cluster.length && item.top >= clusterEnd) finish();
        const used = new Set(cluster.filter((c) => c.top + c.height > item.top).map((c) => c.col));
        let col = 0;
        while (used.has(col)) col++;
        item.col = col;
        cluster.push(item);
        clusterEnd = Math.max(clusterEnd, item.top + item.height);
    });
    if (cluster.length) finish();
    return placed;
}

/**
 * Horizontal place of an event among `cols` overlapping ones: they fan out and overlap (each later one on top),
 * so every title stays readable where it starts instead of being squeezed into a thin column.
 */
function cascade(col: number, cols: number): CSSProperties {
    if (cols === 1) return { left: 2, width: 'calc(100% - 4px)' };
    const step = 100 / (cols + 1);
    const left = col * step;
    const width = col === cols - 1 ? 100 - left : step * 2.2;
    return { left: `calc(${left}% + 2px)`, width: `calc(${width}% - 4px)`, zIndex: 1 + col };
}

// ---- drag state ------------------------------------------------------------------------------

interface DragStart {
    o: Occurrence;
    resize: boolean;
    x: number;
    y: number;
    grabOffset: number;
    width: number;
    moving: boolean;
}

/** What the drag looks like right now (drives rendering). */
interface DragView {
    key: string;
    x: number;
    y: number;
    width: number;            // the chip's width, for the month "ghost"
    day: string | null;       // month: target day; week: target column
    minutes?: number;         // week move: new start, minutes after midnight
    endMin?: number;          // week resize: new end, minutes after midnight of the start day
}

export function Calendar() {
    useDocumentTitle('Calendar');
    const { toast, undoable, setShortcutsOpen } = useUi();
    const [params, setParams] = useSearchParams();
    const narrow = useMediaQuery('(max-width: 700px)');
    const wide = useMediaQuery('(min-width: 1101px)'); // room for the details pane beside the list

    const [view, setViewState] = useState<View>(() => {
        const saved = localStorage.getItem(VIEW_KEY) as View | null;
        return saved && VIEWS.includes(saved) ? saved : (window.matchMedia('(max-width: 700px)').matches ? 'agenda' : 'month');
    });
    const [focus, setFocus] = useState(() => parseDayKey(params.get('date')) ?? startOfDay(new Date()));
    const [highlight, setHighlight] = useState<string | null>(() => (parseDayKey(params.get('date')) ? params.get('date') : null));
    const [loaded, setLoaded] = useState<CalendarWindow>(EMPTY);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [reloads, setReloads] = useState(0);
    const [hidden, setHidden] = useState<Set<number>>(new Set());
    const [hideRepeats, setHideRepeats] = useState(() => localStorage.getItem(REPEATS_KEY) === '1');
    const [hiddenColors, setHiddenColors] = useState<string[]>(() => readJson(HIDDEN_COLORS_KEY, []));
    const [colorNames, setColorNames] = useState<Record<string, string>>(() => readJson(COLOR_NAMES_KEY, {}));
    const [renaming, setRenaming] = useState<string | null>(null);
    const [draft, setDraft] = useState<EventDraft | null>(null);
    const [clashAnchor, setClashAnchor] = useState<HTMLButtonElement | null>(null);
    const [peek, setPeek] = useState<{ o: Occurrence; anchor: HTMLElement } | null>(null);
    const [quick, setQuick] = useState<{ start: Date; end: Date; anchor: HTMLElement } | null>(null);
    const [listPick, setListPick] = useState<Occurrence | null>(null); // the event shown beside the list
    const [moreDay, setMoreDay] = useState<{ key: string; anchor: HTMLElement } | null>(null);
    const [drag, setDrag] = useState<DragView | null>(null);
    const [unscheduled, setUnscheduled] = useState<Todo[]>([]);
    const [todoDrag, setTodoDrag] = useState<Todo | null>(null);            // shown while a to-do is dragged
    const [todoOver, setTodoOver] = useState<{ day: string; minutes?: number } | null>(null);
    const draggedTodo = useRef<Todo | null>(null);
    // week view: dragging over empty time to start an event there
    const [select, setSelect] = useState<{ day: string; from: number; to: number; live: boolean } | null>(null);
    const selectStart = useRef<{ day: string; col: HTMLElement; at: number; y: number; moving: boolean; from: number; to: number } | null>(null);
    const [nowMs, setNowMs] = useState(() => Date.now()); // ticks every 30 s: now line, Up next countdown
    const [today, setToday] = useState<Occurrence[]>([]); // today's events, whatever is on screen

    const dragStart = useRef<DragStart | null>(null);
    const weekScroll = useRef<HTMLDivElement>(null);
    const agendaRef = useRef<HTMLDivElement>(null);
    const scrolledWeek = useRef(false);
    const viewRef = useRef<HTMLDivElement>(null);
    const [slideDir, setSlideDir] = useState(0); // -1 / 1: the last move went back / forward; 0: the view changed

    if (select && !select.live && !draft && !quick) setSelect(null);

    const { from, to } = rangeFor(view, focus, narrow);
    const period = view === 'week' && narrow ? `${PHONE_DAYS} days` : PERIOD[view];
    const fromIso = from.toISOString();
    const toIso = to.toISOString();
    const reload = useCallback(() => {
        setReloads((n) => n + 1);
        window.dispatchEvent(new Event(CALENDAR_CHANGED)); // reminders pick up the change
    }, []);

    // ---- loading ------------------------------------------------------------------------------

    useEffect(() => {
        let cancelled = false;
        api.get<Item<CalendarWindow>>('/calendar' + qs({ from: fromIso, to: toIso }))
            .then((response) => { if (!cancelled) { setLoaded(response.data); setError(''); } })
            .catch((failure: Error) => { if (!cancelled) setError(failure.message); })
            .finally(() => { if (!cancelled) setLoading(false); });
        return () => { cancelled = true; };
    }, [fromIso, toIso, reloads]);

    // today's events for the Up next card (the calendar may be showing another month)
    const todayStamp = dayKey(new Date(nowMs));
    useEffect(() => {
        let cancelled = false;
        const from = parseDayKey(todayStamp)!;
        api.get<Item<CalendarWindow>>('/calendar' + qs({ from: from.toISOString(), to: addDays(from, 1).toISOString() }))
            .then((response) => { if (!cancelled) setToday(response.data.events); })
            .catch(() => { /* the card just stays as it was */ });
        return () => { cancelled = true; };
    }, [todayStamp, reloads]);

    // open to-dos without a due date, for the side panel
    useEffect(() => {
        let cancelled = false;
        api.get<Page<Todo>>('/todos' + qs({ status: 'open', per_page: 500 }))
            .then((response) => { if (!cancelled) setUnscheduled(response.data.filter((t) => !t.due_at)); })
            .catch(() => { /* the panel just stays as it was */ });
        return () => { cancelled = true; };
    }, [reloads]);

    // A date in the URL (from the dashboard or quick search) moves the calendar there.
    const dateParam = params.get('date');
    const [seenDate, setSeenDate] = useState(dateParam);
    if (dateParam !== seenDate) {
        setSeenDate(dateParam);
        const date = parseDayKey(dateParam);
        if (date) {
            setFocus(date);
            setHighlight(dateParam);
        }
    }

    // keep the "now" line moving
    useEffect(() => {
        const timer = window.setInterval(() => setNowMs(Date.now()), 30 * 1000);
        return () => window.clearInterval(timer);
    }, []);

    const data = useMemo(() => {
        const visible = (o: Occurrence) => !hidden.has(o.event_id) && !(hideRepeats && o.is_recurring) && !hiddenColors.includes(eventColor(o));
        return {
            ...loaded,
            events: loaded.events.filter(visible),
            conflicts: loaded.conflicts.filter((c) => visible(c.first) && visible(c.second)),
        };
    }, [loaded, hidden, hideRepeats, hiddenColors]);

    // colours in use (events, not repeats), for the legend
    const colorCounts = useMemo(() => {
        const seen = new Map<number, string>();
        loaded.events.forEach((o) => { if (!hidden.has(o.event_id)) seen.set(o.event_id, eventColor(o)); });
        const counts: Record<string, number> = {};
        seen.forEach((c) => { counts[c] = (counts[c] ?? 0) + 1; });
        return COLORS.filter((c) => counts[c] || hiddenColors.includes(c)).map((c) => ({ color: c, count: counts[c] ?? 0 }));
    }, [loaded, hidden, hiddenColors]);

    function toggleColor(color: string) {
        const next = hiddenColors.includes(color) ? hiddenColors.filter((c) => c !== color) : [...hiddenColors, color];
        setHiddenColors(next);
        try { localStorage.setItem(HIDDEN_COLORS_KEY, JSON.stringify(next)); } catch { /* private mode */ }
    }

    function nameColor(color: string, name: string) {
        const next = { ...colorNames };
        if (name.trim()) next[color] = name.trim().slice(0, 30); else delete next[color];
        setColorNames(next);
        setRenaming(null);
        try { localStorage.setItem(COLOR_NAMES_KEY, JSON.stringify(next)); } catch { /* private mode */ }
    }
    const repeatCount = useMemo(() => new Set(loaded.events.filter((o) => o.is_recurring).map((o) => o.event_id)).size, [loaded]);

    function toggleRepeats() {
        const next = !hideRepeats;
        setHideRepeats(next);
        try { localStorage.setItem(REPEATS_KEY, next ? '1' : '0'); } catch { /* private mode */ }
    }
    const clashKeys = useMemo(() => new Set(data.conflicts.flatMap((c) => [occKey(c.first), occKey(c.second)])), [data]);
    const byDay = useMemo(() => {
        const days: Record<string, { events: Occurrence[]; todos: Todo[] }> = {};
        const bucket = (key: string) => (days[key] ??= { events: [], todos: [] });
        data.events.forEach((o) => {
            if (!isBar(o)) { bucket(dayKey(new Date(o.start))).events.push(o); return; }
            const end = ms(o.end);
            for (let d = startOfDay(new Date(o.start)), n = 0; d.getTime() < end && n < 62; d = addDays(d, 1), n++) bucket(dayKey(d)).events.push(o);
        });
        Object.values(days).forEach((day) => day.events.sort((a, b) => Number(isBar(b)) - Number(isBar(a)) || ms(a.start) - ms(b.start)));
        data.todos.forEach((t) => t.due_at && bucket(dayKey(new Date(t.due_at))).todos.push(t));
        return days;
    }, [data]);

    // ---- navigation -----------------------------------------------------------------------

    function setView(next: View, date?: Date) {
        setSlideDir(0);
        setViewState(next);
        localStorage.setItem(VIEW_KEY, next);
        if (date) setFocus(date);
    }

    function step(direction: number) {
        setSlideDir(direction);
        setFocus((f) => (view === 'week' ? addDays(f, (narrow ? PHONE_DAYS : 7) * direction)
            : view === 'day' ? addDays(f, direction)
                : new Date(f.getFullYear(), f.getMonth() + direction, 1)));
    }

    // phones and tablets: swipe left / right to page
    const swipe = useRef<{ x: number; y: number; t: number } | null>(null);
    function swipeStart(event: ReactTouchEvent) {
        const touch = event.touches[0];
        swipe.current = event.touches.length === 1 ? { x: touch.clientX, y: touch.clientY, t: event.timeStamp } : null;
    }
    function swipeEnd(event: ReactTouchEvent) {
        const start = swipe.current;
        swipe.current = null;
        if (!start) return;
        const touch = event.changedTouches[0];
        const dx = touch.clientX - start.x;
        const dy = touch.clientY - start.y;
        // a quick, clearly sideways flick (not a scroll or a drag of something)
        if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.6 && event.timeStamp - start.t < 700) step(dx < 0 ? 1 : -1);
    }

    function goToday() {
        setSlideDir(Math.sign(startOfDay(new Date()).getTime() - focus.getTime()));
        setFocus(startOfDay(new Date()));
        setHighlight(null);
        if (dateParam) setParams((p) => { p.delete('date'); return p; }, { replace: true });
    }

    // ---- creating and editing -------------------------------------------------------------

    const newEventAt = useCallback((date: Date, hour = 9, minute = 0) => {
        const start = new Date(date.getFullYear(), date.getMonth(), date.getDate(), hour, minute);
        setDraft({ event: null, start, end: new Date(start.getTime() + 60 * 60 * 1000) });
    }, []);

    /** The quick-add box next to what was clicked; a one-hour slot unless a range is given. */
    function quickAt(anchor: HTMLElement, date: Date, hour = 9, minute = 0, length = 60) {
        setPeek(null);
        const start = new Date(date.getFullYear(), date.getMonth(), date.getDate(), hour, minute);
        setQuick({ start, end: new Date(start.getTime() + length * 60000), anchor });
    }

    const editEvent = useCallback(async (id: number) => {
        try {
            const response = await api.get<Item<CalendarEvent>>('/events/' + id);
            setDraft({ event: response.data });
        } catch (failure) {
            toast((failure as Error).message);
        }
    }, [toast]);

    function newEvent() {
        const today = startOfDay(new Date());
        const inView = view === 'day' ? dayKey(focus) === dayKey(today) : view === 'week'
            ? dayKey(weekStart(focus)) === dayKey(weekStart(today))
            : focus.getMonth() === today.getMonth() && focus.getFullYear() === today.getFullYear();
        newEventAt(inView ? today : (view === 'week' ? weekStart(focus) : focus), Math.min(new Date().getHours() + 1, 23));
    }

    function deleteEvent(event: CalendarEvent) {
        setDraft(null);
        setHidden((set) => new Set(set).add(event.id));
        const unhide = () => setHidden((set) => { const next = new Set(set); next.delete(event.id); return next; });
        undoable(`Deleted "${event.title}"${event.recurrence !== 'none' ? ' and every repeat' : ''}`, {
            commit: async (keepalive) => {
                await api.del('/events/' + event.id, { keepalive });
                if (!keepalive) { reload(); unhide(); }
            },
            undo: unhide,
        });
    }

    // Links from quick search: ?new=1 opens a new event, ?event=<id> opens that event.
    const wantsNew = params.has('new');
    const eventParam = Number(params.get('event')) || null;
    useEffect(() => {
        if (!wantsNew && !eventParam) return;
        // A one-shot command in the URL: act on it, then remove it from the URL.
        // eslint-disable-next-line react-hooks/set-state-in-effect
        if (wantsNew) newEventAt(startOfDay(new Date()), Math.min(new Date().getHours() + 1, 23));
        else if (eventParam) editEvent(eventParam);
        setParams((p) => { p.delete('new'); p.delete('event'); return p; }, { replace: true });
    }, [wantsNew, eventParam, newEventAt, editEvent, setParams]);

    useShortcuts([
        { keys: 'n', label: 'New event', run: newEvent, group: 'Calendar' },
        { keys: 't', label: 'Go to today', run: goToday, group: 'Calendar' },
        { keys: 'ArrowLeft', label: 'Previous month / week / day', run: () => step(-1), group: 'Calendar' },
        { keys: 'ArrowRight', label: 'Next month / week / day', run: () => step(1), group: 'Calendar' },
        { keys: 'k', label: 'Previous (like ←)', run: () => step(-1), group: 'Calendar' },
        { keys: 'j', label: 'Next (like →)', run: () => step(1), group: 'Calendar' },
        { keys: 'm', label: 'Month view', run: () => setView('month'), group: 'Calendar' },
        { keys: 'w', label: 'Week view', run: () => setView('week'), group: 'Calendar' },
        { keys: 'd', label: 'Day view', run: () => setView('day'), group: 'Calendar' },
        { keys: 'l', label: 'List view', run: () => setView('agenda'), group: 'Calendar' },
        { keys: 'r', label: 'Show / hide repeating events', run: toggleRepeats, group: 'Calendar' },
        { keys: 'Escape', label: 'Cancel a drag', run: null, group: 'Calendar' },
        { keys: 'Click', label: 'Add an event on a day or a time slot', run: null, group: 'Calendar, with the mouse' },
        { keys: 'Drag', label: 'Move an event (in week view, drag its bottom edge to change its length)', run: null, group: 'Calendar, with the mouse' },
    ]);

    // The "how to" card behind the ? button: marked with a dot until it has been opened once.
    const [helpAnchor, setHelpAnchor] = useState<HTMLElement | null>(null);
    const [tipSeen, setTipSeen] = useState(() => {
        try { return localStorage.getItem(TIP_KEY) === '1'; } catch { return true; }
    });
    function dismissTip() {
        setTipSeen(true);
        try { localStorage.setItem(TIP_KEY, '1'); } catch { /* private mode: hidden for this visit */ }
    }

    /** Phone month grid: the bars are too small to aim at, so any tap in a day opens that day in the list. */
    function openDayInList(key: string) {
        setHighlight(key);
        setView('agenda', parseDayKey(key)!);
    }

    /** Clicking an event shows the quick look next to it; Edit opens the full dialog. */
    function openOccurrence(event: ReactMouseEvent<HTMLElement>, o: Occurrence) {
        event.stopPropagation();
        if (narrow && view === 'month') openDayInList(dayKey(new Date(o.start)));
        else if (view === 'agenda' && wide) setListPick(o);
        else setPeek(peek && occKey(peek.o) === occKey(o) ? null : { o, anchor: event.currentTarget });
    }

    /** Titles of the events an occurrence overlaps. */
    const clashesWith = (o: Occurrence) => data.conflicts
        .filter((c) => occKey(c.first) === occKey(o) || occKey(c.second) === occKey(o))
        .map((c) => (occKey(c.first) === occKey(o) ? c.second.title : c.first.title));

    const peekActions = {
        onEdit: (event: CalendarEvent) => { setPeek(null); setDraft({ event }); },
        onDuplicate: (event: CalendarEvent) => { setPeek(null); setDraft({ event: null, copy: event }); },
        onDelete: (event: CalendarEvent) => { setPeek(null); setListPick(null); deleteEvent(event); },
    };

    // ---- drag to move / resize ----------------------------------------------------------

    function startDrag(event: ReactPointerEvent<HTMLElement>, o: Occurrence) {
        if (event.button !== 0 || narrow || view === 'agenda' || (view !== 'month' && isBar(o))) return;
        const chip = event.currentTarget;
        dragStart.current = {
            o,
            resize: !!(event.target as HTMLElement).closest('.resize'),
            x: event.clientX,
            y: event.clientY,
            grabOffset: view !== 'month' ? event.clientY - chip.getBoundingClientRect().top : 0,
            width: chip.offsetWidth,
            moving: false,
        };
    }

    const latest = useRef<{ view: View; finish: (cancel: boolean) => void }>({ view, finish: () => {} });

    useEffect(() => {
        const minutesAt = (col: Element, clientY: number) => {
            const y = clientY - col.getBoundingClientRect().top;
            return Math.max(0, Math.min(24 * 60 - SNAP_MIN, Math.round((y / HOUR_PX) * 60 / SNAP_MIN) * SNAP_MIN));
        };

        // week view: pressing on empty time (the column itself, not an event) may become a drag that marks out a new event
        const onDown = (event: PointerEvent) => {
            const col = event.target as HTMLElement;
            if (event.button !== 0 || !col.matches?.('.week-col[data-col]') || window.matchMedia('(max-width: 700px)').matches) return;
            const y = event.clientY - col.getBoundingClientRect().top;
            const at = Math.min(24 * 60 - SNAP_MIN, Math.floor((y / HOUR_PX) * 60 / SNAP_MIN) * SNAP_MIN);
            selectStart.current = { day: col.dataset.col!, col, at, y: event.clientY, moving: false, from: at, to: at + SNAP_MIN };
        };

        const onMove = (event: PointerEvent) => {
            const sel = selectStart.current;
            if (sel) {
                if (!sel.moving) {
                    if (Math.abs(event.clientY - sel.y) < 5) return;
                    sel.moving = true;
                    document.body.classList.add('cal-dragging');
                }
                event.preventDefault();
                const y = event.clientY - sel.col.getBoundingClientRect().top;
                const at = Math.max(0, Math.min(24 * 60, Math.round((y / HOUR_PX) * 60 / SNAP_MIN) * SNAP_MIN));
                // at least one step long, whichever way the pointer went
                const from = Math.min(sel.at, at);
                const to = Math.max(at, sel.at + SNAP_MIN, from + SNAP_MIN);
                sel.from = Math.min(from, 24 * 60 - SNAP_MIN);
                sel.to = Math.min(to, 24 * 60);
                setSelect({ day: sel.day, from: sel.from, to: sel.to, live: true });
                return;
            }
            const d = dragStart.current;
            if (!d) return;
            if (!d.moving) {
                if (Math.hypot(event.clientX - d.x, event.clientY - d.y) < 5) return;
                d.moving = true;
                document.body.classList.add('cal-dragging');
            }
            event.preventDefault();
            const key = occKey(d.o);
            const under = document.elementFromPoint(event.clientX, event.clientY);

            if (latest.current.view === 'month') {
                const day = under?.closest<HTMLElement>('[data-day]');
                setDrag({ key, x: event.clientX, y: event.clientY, width: d.width, day: day?.dataset.day ?? null });
                return;
            }
            if (d.resize) {
                const startDay = dayKey(new Date(d.o.start));
                const col = document.querySelector(`[data-col="${startDay}"]`);
                if (!col) return;
                const startMin = (ms(d.o.start) - parseDayKey(startDay)!.getTime()) / 60000;
                const y = event.clientY - col.getBoundingClientRect().top;
                const endMin = Math.min(24 * 60, Math.max(startMin + SNAP_MIN, Math.round((y / HOUR_PX) * 60 / SNAP_MIN) * SNAP_MIN));
                setDrag({ key, x: event.clientX, y: event.clientY, width: d.width, day: startDay, endMin });
                return;
            }
            const col = under?.closest<HTMLElement>('[data-col]');
            if (!col) return;
            setDrag({ key, x: event.clientX, y: event.clientY, width: d.width, day: col.dataset.col!, minutes: minutesAt(col, event.clientY - d.grabOffset + 4) });
        };

        const endSelect = (cancel: boolean, x = 0, y = 0) => {
            const sel = selectStart.current;
            selectStart.current = null;
            document.body.classList.remove('cal-dragging');
            if (!sel?.moving) return; // a plain click: the column's click handler adds a one-hour event
            swallowNextClick();
            if (cancel) {
                setSelect(null);
                return;
            }
            const start = parseDayKey(sel.day)!;
            const end = parseDayKey(sel.day)!;
            start.setMinutes(sel.from);
            end.setMinutes(sel.to);
            setSelect({ day: sel.day, from: sel.from, to: sel.to, live: false }); // stays until the box closes
            setPeek(null);
            setQuick({ start, end, anchor: pointAnchor(x, y) });
        };
        // a drag cancelled with Escape: the button is still down, and letting go must not count as a click
        let cancelledDrag = false;
        const onUp = (event: PointerEvent) => {
            if (cancelledDrag) {
                cancelledDrag = false;
                swallowNextClick();
            }
            if (selectStart.current) endSelect(false, event.clientX, event.clientY);
            else latest.current.finish(false);
        };
        const onKey = (event: KeyboardEvent) => {
            if (event.key !== 'Escape') return;
            if (selectStart.current?.moving) { cancelledDrag = true; endSelect(true); }
            else if (dragStart.current?.moving) { cancelledDrag = true; latest.current.finish(true); }
        };

        document.addEventListener('pointerdown', onDown);
        document.addEventListener('pointermove', onMove);
        document.addEventListener('pointerup', onUp);
        document.addEventListener('pointercancel', onUp);
        document.addEventListener('keydown', onKey);
        return () => {
            document.removeEventListener('pointerdown', onDown);
            document.removeEventListener('pointermove', onMove);
            document.removeEventListener('pointerup', onUp);
            document.removeEventListener('pointercancel', onUp);
            document.removeEventListener('keydown', onKey);
            document.body.classList.remove('cal-dragging');
        };
    }, []);

    // ---- dragging to-dos (HTML drag and drop) ------------------------------------------------

    function startTodoDrag(e: ReactDragEvent, todo: Todo) {
        draggedTodo.current = todo;
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', todo.title);
        window.setTimeout(() => setTodoDrag(todo), 0); // changing the page inside dragstart can cancel the drag
    }

    function endTodoDrag() {
        draggedTodo.current = null;
        setTodoDrag(null);
        setTodoOver(null);
    }

    /** A day (month cell, week to-do row) or, with `timed`, a week column where a to-do can be dropped. */
    function todoTarget(day: string, timed = false) {
        const minutesAt = (e: ReactDragEvent<HTMLElement>) => {
            if (!timed) return undefined;
            const offset = e.clientY - e.currentTarget.getBoundingClientRect().top;
            return Math.min(24 * 60 - SNAP_MIN, Math.max(0, Math.round((offset / HOUR_PX) * 60 / SNAP_MIN) * SNAP_MIN));
        };
        const over = (e: ReactDragEvent<HTMLElement>) => {
            if (!draggedTodo.current) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = 'move';
            const minutes = minutesAt(e);
            setTodoOver((o) => (o && o.day === day && o.minutes === minutes ? o : { day, minutes }));
        };
        return {
            onDragEnter: over,
            onDragOver: over,
            onDragLeave: (e: ReactDragEvent<HTMLElement>) => {
                // relatedTarget is often missing on dragleave, so go by where the pointer is
                const r = e.currentTarget.getBoundingClientRect();
                const inside = e.clientX > r.left && e.clientX < r.right && e.clientY > r.top && e.clientY < r.bottom;
                if (!inside) setTodoOver((o) => (o?.day === day ? null : o));
            },
            onDrop: (e: ReactDragEvent<HTMLElement>) => {
                const todo = draggedTodo.current;
                if (!todo) return;
                e.preventDefault();
                e.stopPropagation();
                const minutes = minutesAt(e);
                endTodoDrag();
                scheduleTodo(todo, day, minutes);
            },
        };
    }

    /** New due date: the dropped time, else the to-do's own time of day, else 9 AM. Undo puts the old one back. */
    async function scheduleTodo(todo: Todo, day: string, minutes?: number) {
        const due = parseDayKey(day)!;
        if (minutes !== undefined) due.setMinutes(minutes);
        else if (todo.due_at) due.setHours(new Date(todo.due_at).getHours(), new Date(todo.due_at).getMinutes());
        else due.setHours(9, 0);
        const before = todo.due_at;
        const after = due.toISOString();
        if (before && ms(before) === due.getTime()) return;

        // show it in its new place at once
        setLoaded((l) => ({ ...l, todos: [...l.todos.filter((t) => t.id !== todo.id), { ...todo, due_at: after }] }));
        setUnscheduled((list) => list.filter((t) => t.id !== todo.id));
        try {
            await api.patch('/todos/' + todo.id, { due_at: after });
            reload();
            toast(`"${todo.title}" is due ${fmtDay(after)} · ${fmtTime(after)}`, {
                label: 'Undo',
                onClick: () => {
                    api.patch('/todos/' + todo.id, { due_at: before }).then(reload).catch((failure: Error) => toast(failure.message));
                },
            }, 6000);
        } catch (failure) {
            toast((failure as Error).message);
            reload();
        }
    }

    async function finishDrag(cancel: boolean) {
        const d = dragStart.current;
        const target = drag;
        dragStart.current = null;
        setDrag(null);
        document.body.classList.remove('cal-dragging');
        if (!d || !d.moving) return;
        swallowNextClick(); // the click that ends a drag must not also open the event or add one
        if (cancel || !target || !target.day) return;

        // how far the occurrence moved (or how much longer it got)
        let days = 0;
        let startShift = 0;
        let endShift = 0;
        if (view === 'month') {
            days = Math.round((parseDayKey(target.day)!.getTime() - startOfDay(new Date(d.o.start)).getTime()) / 86400000);
        } else if (d.resize && target.endMin !== undefined) {
            endShift = parseDayKey(target.day)!.getTime() + target.endMin * 60000 - ms(d.o.end);
        } else if (target.minutes !== undefined) {
            startShift = endShift = parseDayKey(target.day)!.getTime() + target.minutes * 60000 - ms(d.o.start);
        }
        if (!days && !startShift && !endShift) return;

        try {
            const series = (await api.get<Item<CalendarEvent>>('/events/' + d.o.event_id)).data;
            const before = {
                starts_at: series.starts_at,
                ends_at: series.ends_at,
                recurrence_until: series.recurrence_until ? series.recurrence_until.slice(0, 10) : null,
            };
            const after: Partial<typeof before> = days
                ? { starts_at: shiftDays(series.starts_at, days), ends_at: shiftDays(series.ends_at, days) }
                : { starts_at: shiftMs(series.starts_at, startShift), ends_at: shiftMs(series.ends_at, endShift) };
            if (series.recurrence !== 'none' && before.recurrence_until && (days || startShift)) {
                const until = parseDayKey(before.recurrence_until)!;
                until.setDate(until.getDate() + (days || Math.round(startShift / 86400000)));
                after.recurrence_until = dayKey(until);
            }
            await api.patch('/events/' + d.o.event_id, after);
            reload();
            toast(`${d.resize ? 'Changed the length of' : 'Moved'} "${series.title}"${series.recurrence !== 'none' ? ' (every repeat)' : ''}`, {
                label: 'Undo',
                onClick: () => {
                    api.patch('/events/' + d.o.event_id, before).then(reload).catch((failure: Error) => toast(failure.message));
                },
            }, 6000);
        } catch (failure) {
            toast((failure as Error).message);
            reload();
        }
    }

    useEffect(() => {
        latest.current = { view, finish: finishDrag };
    });

    // ---- transitions: paging slides in from the side it came from; another view fades in ----------

    const shown = view + '|' + fromIso;
    const lastShown = useRef(shown);
    useLayoutEffect(() => {
        const el = viewRef.current;
        if (lastShown.current === shown || !el) return;
        lastShown.current = shown;
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || !el.animate) return;
        const dir = slideDir;
        el.animate(
            dir ? [{ opacity: 0.35, transform: `translateX(${dir * 28}px)` }, { opacity: 1, transform: 'none' }]
                : [{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }],
            { duration: dir ? 240 : 200, easing: 'cubic-bezier(.2, .7, .3, 1)' },
        );
    }, [shown, slideDir]);

    // ---- scrolling ------------------------------------------------------------------------

    useLayoutEffect(() => {
        if (view !== 'week' && view !== 'day') { scrolledWeek.current = false; return; }
        if (!scrolledWeek.current && weekScroll.current) {
            weekScroll.current.scrollTop = 7.5 * HOUR_PX; // start the day at 07:30
            scrolledWeek.current = true;
        }
    }, [view]);

    // List view: jump to the chosen day, or in the current month to today / the next day with something on.
    useEffect(() => {
        if (view !== 'agenda' || loading || !agendaRef.current) return;
        const todayKey = dayKey(new Date());
        const groups = [...agendaRef.current.querySelectorAll<HTMLElement>('.agenda-group')];
        const target = (highlight && groups.find((g) => g.dataset.day === highlight))
            || groups.find((g) => (g.dataset.day ?? '') >= todayKey && dayKey(focus).slice(0, 7) === todayKey.slice(0, 7));
        if (target && target !== groups[0]) target.scrollIntoView({ block: 'start' });
    }, [view, loading, data, highlight, focus]);

    // ---- render ---------------------------------------------------------------------------

    const todayKey = dayKey(new Date());
    const title = view === 'day' ? (
        <><strong>{focus.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' })}</strong> {focus.getFullYear()}</>
    ) : view === 'week' ? (() => {
        const start = narrow ? startOfDay(focus) : weekStart(focus);
        const end = addDays(start, narrow ? PHONE_DAYS - 1 : 6);
        const same = start.getMonth() === end.getMonth();
        return <><strong>{start.toLocaleDateString([], { month: same ? 'long' : 'short' })}{same ? '' : ' – ' + end.toLocaleDateString([], { month: 'short' })}</strong> {end.getFullYear()}</>;
    })() : <><strong>{focus.toLocaleDateString([], { month: 'long' })}</strong> {focus.getFullYear()}</>;

    const chipTitle = (o: Occurrence) => `${o.title} · ${o.all_day ? 'all day' : fmtTime(o.start) + '–' + fmtTime(o.end)}${clashKeys.has(occKey(o)) ? ' · overlaps another event' : ''}`;

    /** `day` is the cell it is drawn in (bars are drawn in every day they cover). */
    const eventChip = (o: Occurrence, day?: string) => {
        const clash = clashKeys.has(occKey(o));
        if (isBar(o)) {
            const first = !day || day === dayKey(new Date(o.start));
            const next = day ? addDays(parseDayKey(day)!, 1).getTime() : 0;
            const continues = !!day && ms(o.end) > next;
            return (
                <button key={occKey(o) + (day ?? '')} type="button" title={chipTitle(o)}
                    className={`ev bar c-${eventColor(o)}${first ? '' : ' cont-l'}${continues ? ' cont-r' : ''}${drag?.key === occKey(o) ? ' dragging' : ''}`}
                    onPointerDown={(e) => startDrag(e, o)} onClick={(e) => openOccurrence(e, o)}>
                    <span className="ev-name">{o.title}</span>
                    {o.is_recurring && <span className="ev-rec" aria-label="repeats">↻</span>}
                    {!o.all_day && first && <span className="ev-time">{fmtShortTime(o.start)}</span>}
                </button>
            );
        }
        return (
            <button key={occKey(o)} type="button" className={`ev c-${eventColor(o)}${o.is_recurring ? ' rec' : ''}${clash ? ' clash' : ''}${drag?.key === occKey(o) ? ' dragging' : ''}`}
                title={chipTitle(o)} onPointerDown={(e) => startDrag(e, o)} onClick={(e) => openOccurrence(e, o)}>
                <span className="ev-dot" aria-hidden="true" />
                <span className="ev-name">{o.title}</span>
                {o.is_recurring && <span className="ev-rec" aria-label="repeats">↻</span>}
                {clash && <span className="ev-warn" aria-label="overlaps another event"><TriangleAlert /></span>}
                <span className="ev-time">{fmtShortTime(o.start)}</span>
            </button>
        );
    };

    /** One event block in the week grid; `interactive` is false for the copy that follows the pointer. */
    const weekEvent = ({ o, key, clash, dragging, style, label, interactive, stacked = false }: {
        o: Occurrence; key: string; clash: boolean; dragging: boolean; style: CSSProperties; label: string; interactive: boolean; stacked?: boolean;
    }) => {
        const short = (Number(style.height) || 0) < 38;
        return (
            <button key={key} type="button" className={`week-ev c-${eventColor(o)}${clash ? ' clash' : ''}${short ? ' short' : ''}${stacked ? ' stacked' : ''}${dragging ? ' dragging' : ''}`}
                style={style} title={chipTitle(o)}
                onPointerDown={interactive ? (e) => startDrag(e, o) : undefined}
                onClick={interactive ? (e) => openOccurrence(e, o) : undefined}>
                <strong>{clash && <TriangleAlert className="wk-warn" aria-label="overlaps another event" />}{o.title}{o.is_recurring ? ' ↻' : ''}</strong>
                {/* short blocks keep the whole width for the name; the time is in the tooltip (and shown while dragging) */}
                {(!short || !interactive) && <span>{label}</span>}
                {!short && o.location && (Number(style.height) || 0) >= 56 && <span className="wk-loc">{o.location}</span>}
                <span className="resize" aria-hidden="true" />
            </button>
        );
    };

    const todoChip = (t: Todo) => (
        <Link key={'t' + t.id} to={'/todos?open=' + t.id} title={'To-do due ' + fmtTime(t.due_at!) + (narrow ? '' : ' · drag to change the day')}
            className={'ev-todo' + (t.is_done ? ' done' : '') + (todoDrag?.id === t.id ? ' dragging' : '')}
            draggable={!narrow} onDragStart={(e) => startTodoDrag(e, t)} onDragEnd={endTodoDrag}
            onClick={(e) => {
                e.stopPropagation();
                if (narrow && view === 'month') { e.preventDefault(); openDayInList(dayKey(new Date(t.due_at!))); }
            }}>
            <TodoMark done={t.is_done} /> {t.title}
        </Link>
    );

    function renderMonth() {
        const start = rangeFor('month', focus).from;
        return (
            <div className="cal-month">
                <div className="cal-weekdays" aria-hidden="true">{['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => <span key={d}>{d}</span>)}</div>
                <div className="cal-grid">
                    {[...Array(42)].map((_, i) => {
                        const date = addDays(start, i);
                        const key = dayKey(date);
                        const entry = byDay[key] ?? { events: [], todos: [] };
                        const chips = [...entry.events.map((o) => eventChip(o, key)), ...entry.todos.map(todoChip)];
                        const classes = ['cal-day',
                            date.getMonth() !== focus.getMonth() && 'other', key === todayKey && 'today', key === highlight && 'focus',
                            (date.getDay() === 0 || date.getDay() === 6) && 'weekend', (drag?.day === key || todoOver?.day === key) && 'drop'].filter(Boolean).join(' ');
                        const label = date.getDate() === 1 ? date.toLocaleDateString([], { month: 'short', day: 'numeric' }) : date.getDate();
                        return (
                            <div key={key} className={classes} data-day={key} {...todoTarget(key)} onClick={(e) => {
                                if (narrow) openDayInList(key); else quickAt(e.currentTarget, date);
                            }}>
                                <div className="day-top">
                                    <span className="num">{label}</span>
                                    <button type="button" className="day-add" aria-label={'Add event on ' + key}
                                        onClick={(e) => { e.stopPropagation(); quickAt(e.currentTarget, date); }}><Plus /></button>
                                </div>
                                {chips.slice(0, MAX_PER_DAY)}
                                {chips.length > MAX_PER_DAY && (
                                    <button type="button" className="ev-more" aria-haspopup="dialog"
                                        onClick={(e) => { e.stopPropagation(); if (narrow) openDayInList(key); else setMoreDay({ key, anchor: e.currentTarget }); }}>
                                        +{chips.length - MAX_PER_DAY} more
                                    </button>
                                )}
                            </div>
                        );
                    })}
                </div>
            </div>
        );
    }

    function renderWeek() {
        // week: Monday to Sunday (phones: three days from the focused one); day: just the focused day
        const days = view === 'day' ? [startOfDay(focus)]
            : narrow ? [...Array(PHONE_DAYS)].map((_, i) => addDays(startOfDay(focus), i))
                : [...Array(7)].map((_, i) => addDays(weekStart(focus), i));
        const now = new Date(nowMs);
        const dragged = drag ? data.events.find((o) => occKey(o) === drag.key) : undefined;

        return (
            <div className={'cal-week' + (days.length === 1 ? ' one-day' : '')} style={{ '--cols': days.length } as CSSProperties}>
                <div className="week-head">
                    <span className="gutter" />
                    {days.map((d) => {
                        const key = dayKey(d);
                        return (
                            <button key={key} type="button" className={'week-day' + (key === todayKey ? ' today' : '') + (key === highlight ? ' focus' : '')}
                                onClick={(e) => quickAt(e.currentTarget, d)}>
                                <span className="wd">{d.toLocaleDateString([], { weekday: 'short' })}</span><span className="num">{d.getDate()}</span>
                            </button>
                        );
                    })}
                </div>
                <div className="week-allday">
                    <span className="gutter allday-label">all-day</span>
                    {days.map((d) => {
                        const key = dayKey(d);
                        return (
                            <div key={key} className={'allday-cell' + (todoOver?.day === key && todoOver.minutes === undefined ? ' drop' : '')} data-allday={key} {...todoTarget(key)}>
                                {(byDay[key]?.events ?? []).filter(isBar).map((o) => eventChip(o, key))}
                                {(byDay[key]?.todos ?? []).map(todoChip)}
                            </div>
                        );
                    })}
                </div>
                <div ref={weekScroll} className="week-scroll">
                    <div className="week-body">
                        <div className="hours">
                            {[...Array(24)].map((_, h) => (
                                <div key={h} className="hour" style={{ height: HOUR_PX }}>
                                    <span>{h === 0 ? '' : new Date(2000, 0, 1, h).toLocaleTimeString([], { hour: 'numeric' })}</span>
                                </div>
                            ))}
                        </div>
                        {days.map((d) => {
                            const key = dayKey(d);
                            const dayStart = d.getTime();
                            const dayEnd = addDays(d, 1).getTime();
                            const movingHere = dragged && drag?.minutes !== undefined;
                            const items = data.events
                                .filter((o) => !isBar(o) && ms(o.start) < dayEnd && ms(o.end) > dayStart && !(movingHere && occKey(o) === drag!.key))
                                .map((o) => {
                                    const s = Math.max(ms(o.start), dayStart);
                                    const e = Math.min(ms(o.end), dayEnd);
                                    return { o, top: ((s - dayStart) / 3600000) * HOUR_PX, height: Math.max(((e - s) / 3600000) * HOUR_PX, 20) };
                                });
                            return (
                                <div key={key} className={'week-col' + (key === todayKey ? ' today' : '') + (d.getDay() === 0 || d.getDay() === 6 ? ' weekend' : '')} data-col={key} style={{ height: 24 * HOUR_PX }}
                                    {...todoTarget(key, true)}
                                    onClick={(e) => {
                                        if (e.target !== e.currentTarget) return;
                                        const minutes = Math.min(23 * 60, Math.floor((e.nativeEvent.offsetY / HOUR_PX) * 60 / 30) * 30); // snap to 30 minutes
                                        quickAt(pointAnchor(e.clientX, e.clientY), d, Math.floor(minutes / 60), minutes % 60);
                                        setSelect({ day: key, from: minutes, to: minutes + 60, live: false }); // shows the slot while the box is open
                                    }}>
                                    {layoutDay(items).map(({ o, top, height, col, cols }) => {
                                        const resizing = drag?.key === occKey(o) && drag.endMin !== undefined;
                                        const startMin = (ms(o.start) - dayStart) / 60000;
                                        const shownHeight = resizing ? ((drag!.endMin! - startMin) / 60) * HOUR_PX : height;
                                        return (
                                            weekEvent({
                                                o, key: occKey(o), clash: clashKeys.has(occKey(o)), dragging: drag?.key === occKey(o),
                                                style: { top, height: shownHeight - 2, ...cascade(col, cols) },
                                                stacked: cols > 1,
                                                label: resizing ? fmtTime(o.start) + ' – ' + clock(drag!.endMin!) : fmtShortTime(o.start) + ' – ' + fmtShortTime(o.end),
                                                interactive: true,
                                            })
                                        );
                                    })}
                                    {movingHere && drag!.day === key && (() => {
                                        const length = (ms(dragged!.end) - ms(dragged!.start)) / 60000;
                                        const top = (drag!.minutes! / 60) * HOUR_PX;
                                        const height = Math.max((length / 60) * HOUR_PX, 20);
                                        return weekEvent({
                                            o: dragged!, key: 'moving', clash: clashKeys.has(occKey(dragged!)), dragging: true,
                                            style: { top, height: height - 2, left: 2, width: 'calc(100% - 4px)' },
                                            label: clock(drag!.minutes!) + ' – ' + clock(drag!.minutes! + length), interactive: false,
                                        });
                                    })()}
                                    {select?.day === key && (
                                        <div className="week-select" style={{ top: (select.from / 60) * HOUR_PX, height: ((select.to - select.from) / 60) * HOUR_PX - 2 }} aria-hidden="true">
                                            <strong>(No title)</strong>
                                            <span>{clock(select.from)} – {clock(select.to)}</span>
                                        </div>
                                    )}
                                    {todoDrag && todoOver?.day === key && todoOver.minutes !== undefined && (
                                        <div className="todo-drop" style={{ top: (todoOver.minutes / 60) * HOUR_PX }} aria-hidden="true">
                                            <TodoMark /> <strong>{clock(todoOver.minutes)}</strong> {todoDrag.title}
                                        </div>
                                    )}
                                    {key === todayKey && <div className="now-line" style={{ top: (now.getHours() + now.getMinutes() / 60) * HOUR_PX }} />}
                                </div>
                            );
                        })}
                    </div>
                </div>
            </div>
        );
    }

    const agendaEvent = (o: Occurrence) => {
        const clash = clashKeys.has(occKey(o));
        return (
            <li key={occKey(o)}>
                <button type="button" className={`agenda-row c-${eventColor(o)}${clash ? ' clash' : ''}${listPick && occKey(listPick) === occKey(o) ? ' selected' : ''}`}
                    aria-current={listPick && occKey(listPick) === occKey(o) ? 'true' : undefined} onClick={(e) => openOccurrence(e, o)}>
                    {o.all_day
                        ? <span className="agenda-time">All day</span>
                        : <span className="agenda-time">{fmtTime(o.start)}<small>{fmtTime(o.end)}</small></span>}
                    <span className="dot" />
                    <span className="agenda-title">{o.title}{o.is_recurring && <> <span className="muted">↻</span></>}{o.location && <span className="agenda-loc"> · {o.location}</span>}</span>
                    {clash && <span className="ev-warn" title="Overlaps another event"><TriangleAlert aria-label="overlaps another event" /></span>}
                </button>
            </li>
        );
    };

    const agendaTodo = (t: Todo) => (
        <li key={'t' + t.id}>
            <Link to={'/todos?open=' + t.id} className={'agenda-row' + (t.is_done ? ' done' : '')}>
                <span className="agenda-time">{fmtTime(t.due_at!)}</span>
                <TodoMark done={t.is_done} />
                <span className="agenda-title">{t.title}</span>
            </Link>
        </li>
    );

    function renderAgenda() {
        if (loading) {
            return (
                <div className="cal-agenda">
                    {[0, 1, 2, 3].map((i) => (
                        <section key={i} className="agenda-group" aria-hidden="true">
                            <header className="agenda-head"><span className="sk" style={{ '--w': '180px' } as CSSProperties} /></header>
                            <div className="sk-row"><span className="sk" style={{ '--w': '70px' } as CSSProperties} /><span className="sk round" /><span className="sk" style={{ '--w': '45%' } as CSSProperties} /></div>
                        </section>
                    ))}
                </div>
            );
        }
        const keys = Object.keys(byDay).sort();
        if (!keys.length) {
            return (
                <div className="cal-agenda">
                    <div className="empty-note">🌤️ Nothing scheduled in {focus.toLocaleDateString([], { month: 'long' })}.{' '}
                        <button type="button" className="link-btn" onClick={() => newEventAt(focus)}>Add an event</button>
                    </div>
                </div>
            );
        }
        return (
            <div className="cal-agenda" ref={agendaRef}>
                {keys.map((key) => {
                    const date = parseDayKey(key)!;
                    const { events, todos } = byDay[key];
                    const full = date.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' });
                    const relative = dayLabel(date);
                    const label = /\d/.test(relative) ? full : relative;
                    return (
                        <section key={key} className={'agenda-group' + (key === todayKey ? ' today' : '') + (key === highlight ? ' focus' : '')} data-day={key}>
                            <header className="agenda-head">
                                <span>{label}{label !== full && <> <span className="muted">· {full}</span></>}</span>
                                <button type="button" className="day-add" aria-label={'Add event on ' + full} onClick={(e) => quickAt(e.currentTarget, date)}><Plus /></button>
                            </header>
                            <ul>
                                {[
                                    ...events.map((o) => ({ at: o.start, el: agendaEvent(o) })),
                                    ...todos.map((t) => ({ at: t.due_at!, el: agendaTodo(t) })),
                                ].sort((x, y) => new Date(x.at).getTime() - new Date(y.at).getTime()).map((row) => row.el)}
                            </ul>
                        </section>
                    );
                })}
            </div>
        );
    }

    /** Month / week / day with nothing in it: a friendly note instead of a bare grid. */
    function renderEmpty() {
        if (loading || error || data.events.length || data.todos.length || drag || todoDrag || select) return null;
        const filtered = loaded.events.some((o) => !hidden.has(o.event_id));
        const showAll = () => {
            if (hideRepeats) toggleRepeats();
            setHiddenColors([]);
            try { localStorage.setItem(HIDDEN_COLORS_KEY, '[]'); } catch { /* private mode */ }
        };
        return (
            <div className="cal-empty" role="status">
                <div className="cal-empty-card">
                    <span className="cal-empty-icon" aria-hidden="true"><CalendarPlus /></span>
                    {filtered ? (
                        <>
                            <strong>Everything here is hidden</strong>
                            <span className="muted small">The Repeating or colour filters are hiding this {period}’s events.</span>
                            <button type="button" className="btn small" onClick={showAll}>Show everything</button>
                        </>
                    ) : (
                        <>
                            <strong>Nothing planned {view === 'week' && narrow ? 'in these ' + period : 'this ' + period}</strong>
                            <span className="muted small">Click any {view === 'month' ? 'day' : 'time'} to add something{view !== 'month' ? ', or drag over the hours you want' : ''}.</span>
                            <button type="button" className="btn primary small" onClick={newEvent}><Plus /> Create an event</button>
                        </>
                    )}
                </div>
            </div>
        );
    }

    /** Side panel: what is on now, or next, today, with a countdown. */
    function renderUpNext() {
        const left = today
            .filter((o) => !hidden.has(o.event_id) && !isBar(o) && ms(o.end) > nowMs)
            .sort((a, b) => ms(a.start) - ms(b.start));
        const minutes = (until: number) => {
            const m = Math.max(1, Math.round((until - nowMs) / 60000));
            return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ' ' + (m % 60) + ' min' : ''}`;
        };
        const allDay = today.filter((o) => !hidden.has(o.event_id) && isBar(o)).map((o) => o.title);
        const allDayLine = allDay.length > 0 && <span className="upnext-allday" title={allDay.join(', ')}>All day · {allDay.join(', ')}</span>;
        if (!left.length) {
            return (
                <div className="upnext empty">
                    <span className="upnext-label">Today</span>
                    {allDayLine}
                    <span className="upnext-free">{today.some((o) => !hidden.has(o.event_id) && !isBar(o)) ? 'Nothing else on today.' : allDay.length ? 'No timed events today.' : 'Nothing on today.'}</span>
                </div>
            );
        }
        const [first, ...rest] = left;
        const now = ms(first.start) <= nowMs;
        return (
            <div className={`upnext c-${eventColor(first)}`}>
                <span className="upnext-label">{now ? <><span className="live-dot" aria-hidden="true" /> Happening now</> : 'Up next'}</span>
                <button type="button" className="upnext-ev" onClick={(e) => setPeek({ o: first, anchor: e.currentTarget })}>
                    <strong>{first.title}</strong>
                    <span>{fmtTime(first.start)} – {fmtTime(first.end)}</span>
                </button>
                <span className="upnext-count">{now ? 'Ends in ' + minutes(ms(first.end)) : 'Starts in ' + minutes(ms(first.start))}</span>
                {rest.length > 0 && <span className="upnext-more">{rest.length} more later today</span>}
                {allDayLine}
            </div>
        );
    }

    /** Beside the list: the chosen event, or a short summary of the month. */
    function renderListDetail() {
        const pick = listPick && data.events.find((o) => occKey(o) === occKey(listPick));
        if (pick) {
            return (
                <aside className="cal-detail" aria-label="Event details">
                    <EventPeek key={occKey(pick)} occurrence={pick} clashesWith={clashesWith(pick)} {...peekActions} onClose={() => setListPick(null)} />
                </aside>
            );
        }
        const month = focus.toLocaleDateString([], { month: 'long' });
        const todosDue = data.todos.filter((t) => !t.is_done).length;
        const busiest = Object.entries(byDay).sort((a, b) => b[1].events.length - a[1].events.length)[0];
        return (
            <aside className="cal-detail summary" aria-label={month + ' at a glance'}>
                <h2>{month} at a glance</h2>
                <dl className="glance">
                    <div><dt>Events</dt><dd>{data.events.length}</dd></div>
                    <div><dt>To-dos due</dt><dd>{todosDue}</dd></div>
                    <div className={data.conflicts.length ? 'warn' : ''}><dt>Clashes</dt><dd>{data.conflicts.length}</dd></div>
                </dl>
                {busiest && busiest[1].events.length > 1 && (
                    <p className="muted small">Busiest day: <strong>{parseDayKey(busiest[0])!.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'short' })}</strong> with {busiest[1].events.length} events.</p>
                )}
                <p className="muted small">Pick an event in the list to see its details here.</p>
            </aside>
        );
    }

    const conflicts = data.conflicts;
    const ghost = view === 'month' && drag ? data.events.find((o) => occKey(o) === drag.key) : undefined;

    return (
        <div className={'cal-shell' + (view === 'agenda' ? ' no-side' : '')}>
            {view !== 'agenda' && ( // the list view has no drop targets, so it gets the full width
                <aside className="cal-side" aria-label="To-dos to schedule">
                    <button type="button" className="btn primary cal-create" onClick={newEvent}><Plus /> New event</button>
                    {renderUpNext()}
                    {colorCounts.length > 0 && (
                        <section className="legend" aria-labelledby="legend-h">
                            <div className="unsched-head"><h2 id="legend-h">Colours</h2></div>
                            <ul>
                                {colorCounts.map(({ color, count }) => {
                                    const name = colorNames[color] ?? capitalize(color);
                                    const shown = !hiddenColors.includes(color);
                                    return (
                                        <li key={color} className={`legend-row c-${color}${shown ? '' : ' off'}`}>
                                            {renaming === color ? (
                                                <input className="legend-input" autoFocus defaultValue={colorNames[color] ?? ''} placeholder={capitalize(color)} maxLength={30}
                                                    aria-label={'Name for ' + color}
                                                    onBlur={(e) => nameColor(color, e.target.value)}
                                                    onKeyDown={(e) => {
                                                        if (e.key === 'Enter') nameColor(color, e.currentTarget.value);
                                                        if (e.key === 'Escape') { e.stopPropagation(); setRenaming(null); }
                                                    }} />
                                            ) : (
                                                <button type="button" className="legend-toggle" role="checkbox" aria-checked={shown}
                                                    title={(shown ? 'Hide ' : 'Show ') + name + ' events'} onClick={() => toggleColor(color)}>
                                                    <span className="legend-box">{shown && <Check />}</span>
                                                    <span className="legend-name">{name}</span>
                                                    <span className="legend-count">{count}</span>
                                                </button>
                                            )}
                                            {renaming !== color && (
                                                <button type="button" className="icon-btn legend-edit" aria-label={'Rename ' + name} title="Name this colour (e.g. Work)"
                                                    onClick={() => setRenaming(color)}><Pencil /></button>
                                            )}
                                        </li>
                                    );
                                })}
                            </ul>
                        </section>
                    )}
                    <section className="unsched" aria-labelledby="unsched-h">
                        <div className="unsched-head">
                            <h2 id="unsched-h">Unscheduled</h2>
                            {unscheduled.length > 0 && <span className="count">{unscheduled.length}</span>}
                        </div>
                        {unscheduled.length === 0 ? (
                            <p className="muted small unsched-empty">Every open to-do has a due date.</p>
                        ) : (
                            <>
                                <p className="muted small unsched-tip">Drag a to-do onto a day{view !== 'month' ? ' or a time' : ''} to give it a due date.</p>
                                <ul className="unsched-list">
                                    {unscheduled.map((t) => (
                                        <li key={t.id}>
                                            <Link to={'/todos?open=' + t.id} draggable className={'unsched-item' + (todoDrag?.id === t.id ? ' dragging' : '')}
                                                onDragStart={(e) => startTodoDrag(e, t)} onDragEnd={endTodoDrag}>
                                                <TodoMark /><span className="unsched-title">{t.title}</span>
                                                <span className={'prio-dot p-' + t.priority} title={t.priority + ' priority'} />
                                            </Link>
                                        </li>
                                    ))}
                                </ul>
                            </>
                        )}
                    </section>
                </aside>
            )}

            <section className={'cal-main' + (view === 'week' || view === 'day' ? ' timegrid' : '')}>
            <header className="cal-top">
                <div className="cal-nav">
                    <button type="button" className="btn small" onClick={goToday}>Today</button>
                    <div className="cal-arrows">
                        <button type="button" className="icon-btn" aria-label={'Previous ' + period} onClick={() => step(-1)}><ChevronLeft /></button>
                        <button type="button" className="icon-btn" aria-label={'Next ' + period} onClick={() => step(1)}><ChevronRight /></button>
                    </div>
                    <h1 className="cal-title">{title}</h1>
                    {conflicts.length > 0 && (
                        <button type="button" className="clash-chip" aria-haspopup="true" aria-expanded={!!clashAnchor}
                            onClick={(e) => setClashAnchor(clashAnchor ? null : e.currentTarget)}>
                            <TriangleAlert /> {conflicts.length} clash{conflicts.length === 1 ? '' : 'es'}
                        </button>
                    )}
                </div>
                {clashAnchor && conflicts.length > 0 && (
                    <Popover anchor={clashAnchor} className="clash-pop" onClose={() => setClashAnchor(null)}>
                        <div className="menu-title">Overlapping events {view === 'week' && narrow ? 'in these ' + period : 'this ' + period}</div>
                        {conflicts.map((c) => (
                            <button key={occKey(c.first) + occKey(c.second)} type="button" onClick={() => { setClashAnchor(null); editEvent(c.first.event_id); }}>
                                <span className="clash-item">
                                    <span><strong>{c.first.title}</strong> overlaps <strong>{c.second.title}</strong></span>
                                    <span className="muted small">{fmtDay(c.first.start)} · {fmtTime(c.first.start)}–{fmtTime(c.first.end)} / {fmtTime(c.second.start)}–{fmtTime(c.second.end)}</span>
                                </span>
                            </button>
                        ))}
                    </Popover>
                )}
                <div className="cal-controls">
                    {(repeatCount > 0 || hideRepeats) && (
                        <button type="button" className={'btn small filter-btn' + (hideRepeats ? ' on' : '')} aria-pressed={hideRepeats} onClick={toggleRepeats}
                            title={hideRepeats ? 'Show repeating events again' : 'Hide repeating events (like a daily standup) so one-off plans stand out'}>
                            {hideRepeats ? <EyeOff /> : <Repeat />} <span className="filter-label">{hideRepeats ? 'Repeating hidden' : 'Repeating'}</span>
                        </button>
                    )}
                    <div className="seg" role="group" aria-label="View">
                        {VIEWS.map((v) => (
                            <button key={v} type="button" className={'seg-btn' + (view === v ? ' active' : '')} aria-pressed={view === v}
                                onClick={() => v !== view && setView(v)}>
                                {v === 'week' && narrow ? `${PHONE_DAYS} days` : VIEW_LABEL[v]}
                            </button>
                        ))}
                    </div>
                    <button type="button" className={'icon-btn cal-help' + (tipSeen ? '' : ' fresh')} aria-label="How to use the calendar" aria-haspopup="dialog"
                        aria-expanded={!!helpAnchor} title="How to use the calendar"
                        onClick={(e) => { setHelpAnchor(helpAnchor ? null : e.currentTarget); dismissTip(); }}>
                        <CircleHelp />
                    </button>
                    <button type="button" className="btn primary small cal-new-top" onClick={newEvent} aria-label="New event"><Plus /> <span className="new-label">New event</span></button>
                </div>
            </header>

            {error && <p className="error">{error}</p>}

            <div ref={viewRef} className="cal-view" onTouchStart={swipeStart} onTouchEnd={swipeEnd}>
                {view !== 'agenda' && renderEmpty()}
                {view === 'month' ? renderMonth() : view === 'week' || view === 'day' ? renderWeek() : (
                    <div className="cal-listwrap">
                        {renderAgenda()}
                        {wide && renderListDetail()}
                    </div>
                )}
            </div>

            {helpAnchor && (
                <Popover anchor={helpAnchor} align="right" className="help-pop" role="dialog" onClose={() => setHelpAnchor(null)}>
                    <div className="help-title">Getting around the calendar</div>
                    <ul className="help-list">
                        <li><span className="help-ico"><MousePointerClick /></span><span><strong>Click</strong> a day or a time to add an event there.</span></li>
                        <li><span className="help-ico"><MoveVertical /></span><span>In week view, <strong>drag over the hours</strong> you want to make an event that long.</span></li>
                        <li><span className="help-ico"><Move /></span><span><strong>Drag an event</strong> to move it; drag its bottom edge to change its length.</span></li>
                        <li><span className="help-ico"><TodoMark /></span><span><strong>Drag a to-do</strong> onto a day or a time to set when it is due.</span></li>
                        <li><span className="help-ico"><Repeat /></span><span><strong>Repeating</strong> hides events like a daily standup (or press <kbd className="kbd">R</kbd>).</span></li>
                    </ul>
                    <button type="button" className="help-keys" onClick={() => { setHelpAnchor(null); setShortcutsOpen(true); }}>
                        <Keyboard /> All keyboard shortcuts <kbd className="kbd">?</kbd>
                    </button>
                </Popover>
            )}

            {ghost && drag && (
                <span className={`ev c-${eventColor(ghost)} drag-ghost`} style={{ left: drag.x - 12, top: drag.y - 10, width: drag.width }} aria-hidden="true">
                    <span className="ev-name">{ghost.title}</span> <span className="ev-time">{fmtShortTime(ghost.start)}</span>
                </span>
            )}

            <EventDialog
                draft={draft}
                onClose={() => setDraft(null)}
                onSaved={(created) => {
                    setDraft(null);
                    toast(created ? 'Event added' : 'Event updated');
                    reload();
                }}
                onDelete={deleteEvent}
            />
            </section>

            {quick && (
                <Popover anchor={quick.anchor} className="qadd-pop" role="dialog" onClose={() => setQuick(null)}>
                    <QuickAdd start={quick.start} end={quick.end}
                        onSaved={() => { setQuick(null); toast('Event added'); reload(); }}
                        onMore={(title) => { setQuick(null); setDraft({ event: null, start: quick.start, end: quick.end, title }); }} />
                </Popover>
            )}

            {peek && (
                <Popover anchor={peek.anchor} className="evpeek-pop" role="dialog" onClose={() => setPeek(null)}>
                    <EventPeek key={occKey(peek.o)} occurrence={peek.o} clashesWith={clashesWith(peek.o)} {...peekActions} onClose={() => setPeek(null)} />
                </Popover>
            )}

            {moreDay && (() => {
                const date = parseDayKey(moreDay.key)!;
                const entry = byDay[moreDay.key] ?? { events: [], todos: [] };
                return (
                    <Popover anchor={moreDay.anchor} className="day-pop" role="dialog" onClose={() => setMoreDay(null)}>
                        <div className="day-pop-head">
                            <span className="day-pop-wd">{date.toLocaleDateString([], { weekday: 'short' })}</span>
                            <span className={'day-pop-num' + (moreDay.key === todayKey ? ' today' : '')}>{date.getDate()}</span>
                        </div>
                        <div className="day-pop-list" onClick={() => setMoreDay(null)}>
                            {[
                                ...entry.events.map((o) => ({ at: isBar(o) ? '1970-01-01T00:00:00Z' : o.start, el: eventChip(o) })),
                                ...entry.todos.map((t) => ({ at: t.due_at!, el: todoChip(t) })),
                            ].sort((x, y) => ms(x.at) - ms(y.at)).map((row) => row.el)}
                        </div>
                    </Popover>
                );
            })()}
        </div>
    );
}
