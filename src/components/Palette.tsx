/**
 * Quick search / command palette: ⌘K (Ctrl+K elsewhere), "/" or the Search button in the sidebar.
 * Empty box: quick actions. Typing: GET /api/v1/search over pages, to-dos and events.
 * ↑/↓ move, Enter opens, Esc closes.
 */
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { useUi } from '../context/UiContext';
import { api, qs } from '../lib/api';
import { dayKey, fmtDateTime, fmtDay } from '../lib/format';
import { cycleTheme } from '../lib/theme';
import type { Item, SearchResults } from '../lib/types';
import { Dialog } from './Dialog';
import { CalendarDays, CalendarPlus, FilePlus, FileText, House, Keyboard, ListPlus, Search, Square, SquareCheckBig, SunMoon } from './icons';

interface Entry {
    icon: ReactNode;
    title: string;
    meta?: string;
    href?: string;
    run?: () => void;
    done?: boolean;
    words?: string;
}

interface Group {
    label: string;
    items: Entry[];
}

function useActions(): Entry[] {
    const { setShortcutsOpen } = useUi();
    return [
        { icon: <FilePlus />, title: 'New page', meta: 'Notes', href: '/notes?new=1', words: 'new page note create add' },
        { icon: <ListPlus />, title: 'New to-do', meta: 'To-dos', href: '/todos?new=1', words: 'new todo task create add' },
        { icon: <CalendarPlus />, title: 'New event', meta: 'Calendar', href: '/calendar?new=1', words: 'new event meeting create add' },
        { icon: <House />, title: 'Go to Dashboard', href: '/dashboard', words: 'home dashboard' },
        { icon: <FileText />, title: 'Go to Notes', href: '/notes', words: 'notes pages' },
        { icon: <SquareCheckBig />, title: 'Go to To-dos', href: '/todos', words: 'todos tasks' },
        { icon: <CalendarDays />, title: 'Go to Calendar', href: '/calendar', words: 'calendar events' },
        { icon: <Keyboard />, title: 'Keyboard shortcuts', meta: '?', run: () => setShortcutsOpen(true), words: 'keyboard shortcuts keys help' },
        { icon: <SunMoon />, title: 'Change theme', meta: 'System / light / dark', run: cycleTheme, words: 'theme dark light mode' },
    ];
}

function matching(actions: Entry[], query: string): Entry[] {
    const q = query.toLowerCase();
    return actions.filter((a) => !q || a.title.toLowerCase().includes(q) || (a.words ?? '').includes(q));
}

/** Title with the query's matches marked. */
function highlight(text: string, query: string): ReactNode {
    if (!query) return text;
    const pattern = new RegExp('(' + query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'ig');
    return text.split(pattern).map((part, i) => (i % 2 ? <mark key={i}>{part}</mark> : part));
}

export function Palette() {
    const { paletteOpen, setPaletteOpen } = useUi();
    const close = () => setPaletteOpen(false);
    return (
        <Dialog open={paletteOpen} onClose={close} className="palette" label="Search">
            {paletteOpen && <PaletteBody close={close} />}
        </Dialog>
    );
}

interface Results {
    term: string;
    groups: Group[];
    error: string;
}

/** Mounted each time the palette opens, so it always starts empty. */
function PaletteBody({ close }: { close: () => void }) {
    const navigate = useNavigate();
    const actions = useActions();
    const [query, setQuery] = useState('');
    const [results, setResults] = useState<Results | null>(null);
    const [selected, setSelected] = useState(0);
    const list = useRef<HTMLUListElement>(null);
    const term = query.trim();

    // Search as you type (debounced); answers to older queries are ignored.
    useEffect(() => {
        if (!term) return;
        let stale = false;
        const timer = window.setTimeout(async () => {
            try {
                const { data } = await api.get<Item<SearchResults>>('/search' + qs({ q: term, limit: 6 }));
                if (stale) return;
                setResults({
                    term,
                    error: '',
                    groups: [
                        { label: 'Pages', items: data.notes.map((n) => ({ icon: n.icon || '📄', title: n.title || 'Untitled', meta: 'edited ' + fmtDay(n.updated_at), href: '/notes/' + n.id })) },
                        { label: 'To-dos', items: data.todos.map((t) => ({ icon: t.is_done ? <SquareCheckBig /> : <Square />, title: t.title, done: t.is_done, meta: t.due_at ? 'due ' + fmtDateTime(t.due_at) : '', href: '/todos?open=' + t.id })) },
                        { label: 'Events', items: data.events.map((e) => ({ icon: <CalendarDays />, title: e.title, meta: fmtDateTime(e.starts_at) + (e.recurrence !== 'none' ? ' ↻' : ''), href: `/calendar?date=${dayKey(new Date(e.starts_at))}&event=${e.id}` })) },
                    ],
                });
            } catch (failure) {
                if (!stale) setResults({ term, groups: [], error: (failure as Error).message });
            }
        }, 140);
        return () => {
            stale = true;
            window.clearTimeout(timer);
        };
    }, [term]);

    // Empty box: quick actions. Otherwise the latest search answer plus the matching actions.
    const groups: Group[] = !term
        ? [{ label: 'Quick actions', items: matching(actions, '') }]
        : [...(results?.groups ?? []), { label: 'Actions', items: matching(actions, term) }];
    const error = term && results?.term === term ? results.error : '';
    const items = groups.flatMap((g) => g.items);
    const current = Math.min(selected, Math.max(items.length - 1, 0));

    useEffect(() => {
        list.current?.querySelector(`#pi-${current}`)?.scrollIntoView({ block: 'nearest' });
    }, [current]);

    function choose(index: number) {
        const item = items[index];
        if (!item) return;
        close();
        if (item.run) item.run();
        else if (item.href) navigate(item.href);
    }

    function onKeyDown(event: KeyboardEvent) {
        if (!items.length) return;
        if (event.key === 'ArrowDown') { event.preventDefault(); setSelected((current + 1) % items.length); }
        else if (event.key === 'ArrowUp') { event.preventDefault(); setSelected((current - 1 + items.length) % items.length); }
        else if (event.key === 'Enter') { event.preventDefault(); choose(current); }
    }

    let index = 0;
    return (
        <>
            <div className="palette-input">
                <span className="palette-search-icon" aria-hidden="true"><Search /></span>
                <input
                    type="text"
                    autoFocus
                    value={query}
                    onChange={(e) => { setQuery(e.target.value); setSelected(0); }}
                    onKeyDown={onKeyDown}
                    placeholder="Search pages, to-dos and events…"
                    autoComplete="off"
                    spellCheck={false}
                    role="combobox"
                    aria-expanded="true"
                    aria-controls="palette-list"
                    aria-autocomplete="list"
                    aria-activedescendant={items.length ? 'pi-' + current : undefined}
                />
                <kbd className="kbd">Esc</kbd>
            </div>
            <ul id="palette-list" ref={list} className="palette-list" role="listbox" aria-label="Results">
                {error ? <li className="palette-empty">{error}</li>
                    : !items.length ? <li className="palette-empty">No results for “{term}”</li>
                    : groups.filter((g) => g.items.length).map((g) => [
                        <li key={'g-' + g.label} className="palette-group" role="presentation">{g.label}</li>,
                        ...g.items.map((item) => {
                            const i = index++;
                            return (
                                <li
                                    key={i}
                                    id={'pi-' + i}
                                    className={'palette-item' + (item.done ? ' done' : '')}
                                    role="option"
                                    aria-selected={i === current}
                                    onMouseMove={() => { if (i !== current) setSelected(i); }}
                                    onClick={() => choose(i)}
                                >
                                    <span className="pi-icon">{item.icon}</span>
                                    <span className="pi-title">{highlight(item.title, term)}</span>
                                    {item.meta && <span className="pi-meta">{item.meta}</span>}
                                </li>
                            );
                        }),
                    ])}
            </ul>
            <div className="palette-foot muted small">
                <span><kbd className="kbd">↑</kbd><kbd className="kbd">↓</kbd> move</span>
                <span><kbd className="kbd">↵</kbd> open</span>
            </div>
        </>
    );
}
