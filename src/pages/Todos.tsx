/**
 * To-dos as a small Notion-style database:
 *   - List view: a table you edit in place (title, due date, priority, done)
 *   - Board view: cards grouped by priority; drag a card to another column to change its priority
 *   - Side peek: open a to-do to edit everything, including its notes (description)
 * All to-dos are loaded once; filtering and search happen in the browser.
 * URL: ?status=open|overdue|done, ?open=<id> opens the peek, ?new=1 starts a new to-do.
 */
import { useCallback, useEffect, useRef, useState, type FormEvent, type RefObject } from 'react';
import { useSearchParams } from 'react-router';
import { Dialog } from '../components/Dialog';
import { PriorityPill, SkeletonRows } from '../components/Bits';
import { useUi } from '../context/UiContext';
import { api, qs } from '../lib/api';
import { capitalize, dayKey, fmtDateTime, fmtDue, fromLocalInput, toLocalInput } from '../lib/format';
import { useShortcuts } from '../lib/shortcuts';
import type { Item, Page, Priority, Todo } from '../lib/types';
import { useDocumentTitle } from '../lib/useDocumentTitle';
import { AlignLeft, ArrowUpRight, CalendarIcon, CircleDot, Flag, History, LayoutGrid, List, Plus, Trash2, Type, X } from '../components/icons';

const PRIORITIES: Priority[] = ['high', 'medium', 'low'];
const STATUSES = ['all', 'open', 'overdue', 'done'] as const;
type Status = typeof STATUSES[number];
type View = 'list' | 'board';
const VIEW_KEY = 'noteit.todoView';

/** Same order as the API: open first, then by due date (no date last), newest first. */
function sorted(list: Todo[]): Todo[] {
    return [...list].sort((a, b) =>
        (Number(a.is_done) - Number(b.is_done))
        || (Number(a.due_at === null) - Number(b.due_at === null))
        || (a.due_at && b.due_at ? new Date(a.due_at).getTime() - new Date(b.due_at).getTime() : 0)
        || (b.id - a.id));
}

type Group = 'Overdue' | 'Today' | 'Upcoming' | 'No date' | 'Done';
const GROUPS: Group[] = ['Overdue', 'Today', 'Upcoming', 'No date', 'Done'];

/** Which heading a to-do sits under in the list view. */
function groupOf(t: Todo, todayKey: string): Group {
    if (t.is_done) return 'Done';
    if (t.is_overdue) return 'Overdue';
    if (!t.due_at) return 'No date';
    return dayKey(new Date(t.due_at)) === todayKey ? 'Today' : 'Upcoming';
}

const matchesStatus = (t: Todo, s: Status) =>
    s === 'all' || (s === 'open' && !t.is_done) || (s === 'done' && t.is_done) || (s === 'overdue' && t.is_overdue);

const dueText = (todo: Todo) => (todo.due_at ? fmtDue(todo.due_at) : '');

export function Todos() {
    useDocumentTitle('To-dos');
    const { toast, undoable } = useUi();
    const [params, setParams] = useSearchParams();
    const [todos, setTodos] = useState<Todo[] | null>(null);
    const [error, setError] = useState('');
    const [view, setView] = useState<View>(() => (localStorage.getItem(VIEW_KEY) === 'board' ? 'board' : 'list'));
    const [search, setSearch] = useState('');
    const [peekId, setPeekId] = useState<number | null>(null);
    const [boardAdd, setBoardAdd] = useState<Priority | null>(null);
    const titleInput = useRef<HTMLInputElement>(null);
    const searchInput = useRef<HTMLInputElement>(null);

    const statusParam = params.get('status') as Status | null;
    const status: Status = statusParam && STATUSES.includes(statusParam) ? statusParam : 'all';

    useEffect(() => {
        let cancelled = false;
        api.get<Page<Todo>>('/todos' + qs({ status: 'all', per_page: 500 }))
            .then((response) => { if (!cancelled) setTodos(sorted(response.data)); })
            .catch((failure: Error) => { if (!cancelled) { setTodos([]); setError(failure.message); } });
        return () => { cancelled = true; };
    }, []);

    const replace = useCallback((todo: Todo) => {
        setTodos((list) => sorted([...(list ?? []).filter((t) => t.id !== todo.id), todo]));
    }, []);

    /**
     * PATCH a to-do. The change shows at once; the server's copy replaces it when it answers, and the old
     * values come back (with a toast) if the save fails. Returns the saved copy, or null.
     */
    const update = useCallback(async (id: number, payload: Partial<Todo>): Promise<Todo | null> => {
        let before: Todo | undefined;
        setTodos((list) => {
            before = list?.find((t) => t.id === id);
            return list && before ? sorted(list.map((t) => (t.id === id ? { ...t, ...payload } : t))) : list;
        });
        try {
            const response = await api.patch<Item<Todo>>('/todos/' + id, payload);
            replace(response.data);
            return response.data;
        } catch (failure) {
            toast((failure as Error).message);
            if (before) replace({ ...before, updated_at: new Date().toISOString() }); // new key: inputs show the old values again
            return null;
        }
    }, [replace, toast]);

    async function create(payload: Partial<Todo>): Promise<Todo> {
        const response = await api.post<Item<Todo>>('/todos', payload);
        replace(response.data);
        return response.data;
    }

    function remove(id: number) {
        const list = todos ?? [];
        const index = list.findIndex((t) => t.id === id);
        if (index < 0) return;
        const todo = list[index];
        setTodos(list.filter((t) => t.id !== id));
        undoable(`Deleted "${todo.title}"`, {
            commit: (keepalive) => api.del('/todos/' + id, { keepalive }),
            undo: () => setTodos((current) => sorted([...(current ?? []), todo])),
        });
    }

    function setStatus(next: Status) {
        setParams((p) => {
            if (next === 'all') p.delete('status'); else p.set('status', next);
            return p;
        }, { replace: true });
    }

    function switchView(next: View) {
        setView(next);
        localStorage.setItem(VIEW_KEY, next);
    }

    function startNew() {
        if (view === 'board') setBoardAdd('medium');
        else titleInput.current?.focus();
    }

    // Links from quick search: ?new=1 starts a new to-do, ?open=<id> opens that to-do.
    useEffect(() => {
        if (!todos || (!params.has('new') && !params.has('open'))) return;
        const openId = Number(params.get('open'));
        // One-shot commands in the URL: act on them, then remove them from the URL.
        // eslint-disable-next-line react-hooks/set-state-in-effect
        if (params.has('new')) startNew();
        if (openId && todos.some((t) => t.id === openId)) setPeekId(openId);
        setParams((p) => { p.delete('new'); p.delete('open'); return p; }, { replace: true });
        // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once the to-dos are loaded
    }, [todos !== null, params]);

    useShortcuts([
        { keys: 'n', label: 'New to-do', run: startNew, group: 'To-dos' },
        { keys: 'f', label: 'Filter the list', run: () => searchInput.current?.focus(), group: 'To-dos' },
        { keys: 'v', label: 'Switch list / board', run: () => switchView(view === 'board' ? 'list' : 'board'), group: 'To-dos' },
        ...STATUSES.map((name, i) => ({ keys: String(i + 1), label: `Show ${name}`, run: () => setStatus(name), group: 'To-dos' })),
    ]);

    const all = todos ?? [];
    const q = search.trim().toLowerCase();
    const todayKey = dayKey(new Date());
    const visible = all.filter((t) => matchesStatus(t, status)
        && (!q || t.title.toLowerCase().includes(q) || (t.description || '').toLowerCase().includes(q)));
    const counts: Record<Status, number> = {
        all: all.length,
        open: all.filter((t) => matchesStatus(t, 'open')).length,
        overdue: all.filter((t) => matchesStatus(t, 'overdue')).length,
        done: all.filter((t) => matchesStatus(t, 'done')).length,
    };
    const summary = todos === null ? 'Loading…'
        : [counts.open + ' open', counts.overdue ? counts.overdue + ' overdue' : '', counts.done + ' done'].filter(Boolean).join(' · ');
    const peekTodo = all.find((t) => t.id === peekId) ?? null;

    return (
        <>
            <header className="page-head">
                <div className="page-head-text">
                    <h1>To-dos</h1>
                    <p className="page-sub">{summary}</p>
                </div>
                <button type="button" className="btn primary" onClick={startNew}><Plus /> New to-do</button>
            </header>

            <div className="db-bar">
                <div className="seg" role="group" aria-label="View">
                    {(['list', 'board'] as View[]).map((v) => (
                        <button key={v} type="button" className={'seg-btn' + (view === v ? ' active' : '')} aria-pressed={view === v} onClick={() => switchView(v)}>
                            {v === 'list' ? <><List /> List</> : <><LayoutGrid /> Board</>}
                        </button>
                    ))}
                </div>

                <div className="db-filters" role="group" aria-label="Show">
                    {STATUSES.map((s) => (
                        <button key={s} type="button" className={'db-tab' + (status === s ? ' active' : '')} aria-pressed={status === s} onClick={() => setStatus(s)}>
                            {capitalize(s)} <span className="count">{todos ? counts[s] : ''}</span>
                        </button>
                    ))}
                </div>

                <input ref={searchInput} type="search" className="db-search" placeholder="Search…" aria-label="Search to-dos"
                    value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>

            {view === 'list' ? (
                <section className="db-table" aria-label="To-dos">
                    {/* column titles are visual only: every control in a row has its own label */}
                    <div className="db-row db-head" aria-hidden="true">
                        <span className="db-cell c-check" />
                        <span className="db-cell c-name"><Type /> Name</span>
                        <span className="db-cell c-due"><CalendarIcon /> Due</span>
                        <span className="db-cell c-pri"><Flag /> Priority</span>
                        <span className="db-cell c-act" />
                    </div>
                    <div aria-busy={todos === null}>
                        {todos === null ? <SkeletonRows widths={['45%', '60%', '35%', '50%']} />
                            : visible.length ? GROUPS.map((group) => {
                                const rows = visible.filter((t) => groupOf(t, todayKey) === group);
                                if (!rows.length) return null;
                                const id = 'todo-group-' + group.replace(' ', '-').toLowerCase();
                                return (
                                    <div key={group} className={'db-group g-' + id.slice(11)}>
                                        <h2 className="db-group-h" id={id}>{group} <span className="count">{rows.length}</span></h2>
                                        <div role="list" aria-labelledby={id}>
                                            {rows.map((t) => (
                                                <TodoRow key={t.id + ':' + t.updated_at} todo={t} onUpdate={update} onOpen={() => setPeekId(t.id)} onDelete={() => remove(t.id)} />
                                            ))}
                                        </div>
                                    </div>
                                );
                            }) : (
                                <div className="db-empty">
                                    {q ? 'No to-dos match your search.' : status === 'done' ? 'Nothing finished yet.' : status === 'overdue' ? 'Nothing overdue 🎉' : 'No to-dos. Add one below.'}
                                </div>
                            )}
                    </div>
                    <NewTodoRow inputRef={titleInput} onCreate={create} onError={setError} />
                </section>
            ) : (
                <Board
                    todos={visible}
                    adding={boardAdd}
                    onAdding={setBoardAdd}
                    onCreate={create}
                    onUpdate={update}
                    onMove={(todo, priority) => update(todo.id, { priority })}
                    onOpen={setPeekId}
                />
            )}

            {error && <p className="error">{error}</p>}

            <TodoPeek
                todo={peekTodo}
                onClose={() => setPeekId(null)}
                onUpdate={update}
                onDelete={(id) => { setPeekId(null); remove(id); }}
            />
        </>
    );
}

// ---------------------------------------------------------------------------------------------
// list view
// ---------------------------------------------------------------------------------------------

interface RowProps {
    todo: Todo;
    onUpdate: (id: number, payload: Partial<Todo>) => Promise<Todo | null>;
    onOpen: () => void;
    onDelete: () => void;
}

/** One table row. Keyed by updated_at, so it starts again from the saved values after every save. */
function TodoRow({ todo, onUpdate, onOpen, onDelete }: RowProps) {
    const [title, setTitle] = useState(todo.title);

    function saveTitle() {
        const next = title.trim();
        if (!next) setTitle(todo.title);
        else if (next !== todo.title) onUpdate(todo.id, { title: next });
    }

    return (
        <div className={'db-row' + (todo.is_done ? ' done' : '')} role="listitem">
            <span className="db-cell c-check">
                <input type="checkbox" className="row-done" checked={todo.is_done} aria-label={'Done: ' + todo.title}
                    onChange={(e) => onUpdate(todo.id, { is_done: e.target.checked })} />
            </span>
            <span className="db-cell c-name">
                <input className="cell-input name-input" type="text" maxLength={150} value={title} aria-label="Title"
                    onChange={(e) => setTitle(e.target.value)}
                    onBlur={saveTitle}
                    onKeyDown={(e) => {
                        if (e.key === 'Enter') e.currentTarget.blur();
                        if (e.key === 'Escape') { setTitle(todo.title); window.setTimeout(() => (e.target as HTMLInputElement).blur()); }
                    }} />
                {todo.description && <span className="has-notes" title="Has notes"><AlignLeft /></span>}
            </span>
            <span className="db-cell c-due">
                <DueCell todo={todo} onChange={(due_at) => onUpdate(todo.id, { due_at })} />
            </span>
            <span className="db-cell c-pri">
                <select className={'cell-input pri-select p-' + todo.priority} aria-label="Priority" value={todo.priority}
                    onChange={(e) => onUpdate(todo.id, { priority: e.target.value as Priority })}>
                    {[...PRIORITIES].reverse().map((p) => <option key={p} value={p}>{capitalize(p)}</option>)}
                </select>
            </span>
            <span className="db-cell c-act">
                <button type="button" className="icon-btn" title="Open" aria-label={'Open ' + todo.title} onClick={onOpen}><ArrowUpRight /></button>
                <button type="button" className="icon-btn" title="Delete" aria-label={'Delete ' + todo.title} onClick={onDelete}><Trash2 /></button>
            </span>
        </div>
    );
}

/** The due date as text ("Mon, Dec 7 · 2 PM", red when overdue); click it to pick a new one, saved when the field is left. */
function DueCell({ todo, onChange }: { todo: Todo; onChange: (due: string | null) => void }) {
    const [editing, setEditing] = useState(false);
    const input = useRef<HTMLInputElement>(null);

    useEffect(() => {
        const el = input.current;
        if (!editing || !el) return;
        el.focus();
        try {
            el.showPicker();
        } catch {
            /* not supported, or not allowed: the focused field still works */
        }
    }, [editing]);

    if (!editing) {
        return (
            <button type="button" className={'due-btn' + (todo.is_overdue ? ' overdue' : '') + (todo.due_at ? '' : ' empty')}
                aria-label={todo.due_at ? 'Due ' + dueText(todo) + ', change' : 'Add a due date'} onClick={() => setEditing(true)}>
                {todo.due_at ? dueText(todo) : <><CalendarIcon /> Add date</>}
            </button>
        );
    }
    return (
        <input ref={input} className="cell-input due-input" type="datetime-local" aria-label="Due date"
            defaultValue={todo.due_at ? toLocalInput(todo.due_at) : ''}
            onBlur={(e) => {
                setEditing(false);
                const next = fromLocalInput(e.target.value);
                if (next !== (todo.due_at ? fromLocalInput(toLocalInput(todo.due_at)) : null)) onChange(next);
            }}
            onKeyDown={(e) => {
                if (e.key === 'Enter') e.currentTarget.blur();
                if (e.key === 'Escape') { e.preventDefault(); e.currentTarget.value = todo.due_at ? toLocalInput(todo.due_at) : ''; e.currentTarget.blur(); }
            }} />
    );
}

function NewTodoRow({ inputRef, onCreate, onError }: {
    inputRef: RefObject<HTMLInputElement | null>;
    onCreate: (payload: Partial<Todo>) => Promise<Todo>;
    onError: (message: string) => void;
}) {
    const { toast } = useUi();
    const [title, setTitle] = useState('');
    const [due, setDue] = useState('');
    const [priority, setPriority] = useState<Priority>('medium');

    async function submit(event: FormEvent) {
        event.preventDefault();
        onError('');
        if (!title.trim()) {
            inputRef.current?.focus();
            return;
        }
        try {
            await onCreate({ title: title.trim(), due_at: fromLocalInput(due), priority });
            setTitle('');
            setDue('');
            setPriority('medium');
            inputRef.current?.focus();
            toast('To-do added');
        } catch (failure) {
            onError((failure as Error).message);
        }
    }

    return (
        <form className="db-row db-new" autoComplete="off" onSubmit={submit}>
            <span className="db-cell c-check quick-plus"><Plus /></span>
            <input ref={inputRef} className="db-cell c-name cell-input" type="text" maxLength={150} placeholder="New to-do" aria-label="New to-do title"
                value={title} onChange={(e) => setTitle(e.target.value)} />
            <input className={'db-cell c-due cell-input due-input' + (due ? '' : ' empty')} type="datetime-local" aria-label="Due date"
                value={due} onChange={(e) => setDue(e.target.value)} />
            <select className="db-cell c-pri cell-input" aria-label="Priority" value={priority} onChange={(e) => setPriority(e.target.value as Priority)}>
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
            </select>
            <span className="db-cell c-act"><button type="submit" className="btn small">Add</button></span>
        </form>
    );
}

// ---------------------------------------------------------------------------------------------
// board view
// ---------------------------------------------------------------------------------------------

interface BoardProps {
    todos: Todo[];
    adding: Priority | null;
    onAdding: (priority: Priority | null) => void;
    onCreate: (payload: Partial<Todo>) => Promise<Todo>;
    onUpdate: (id: number, payload: Partial<Todo>) => Promise<Todo | null>;
    onMove: (todo: Todo, priority: Priority) => Promise<Todo | null>;
    onOpen: (id: number) => void;
}

function Board({ todos, adding, onAdding, onCreate, onUpdate, onMove, onOpen }: BoardProps) {
    const [dragId, setDragId] = useState<number | null>(null);
    const [dropOn, setDropOn] = useState<Priority | null>(null);

    function endDrag() {
        setDragId(null);
        setDropOn(null);
    }

    return (
        <div className="board">
            {PRIORITIES.map((p) => {
                const cards = todos.filter((t) => t.priority === p);
                return (
                    <section
                        key={p}
                        className={'board-col' + (dropOn === p ? ' drop' : '')}
                        onDragOver={(e) => { if (dragId === null) return; e.preventDefault(); setDropOn(p); }}
                        onDrop={(e) => {
                            if (dragId === null) return;
                            e.preventDefault();
                            const todo = todos.find((t) => t.id === dragId);
                            if (todo && todo.priority !== p) onMove(todo, p);
                            endDrag();
                        }}
                    >
                        <header className="board-head"><PriorityPill priority={p} /><span className="count">{cards.length}</span></header>
                        <div className="board-cards">
                            {cards.map((t) => (
                                <article
                                    key={t.id}
                                    className={'board-card' + (t.is_done ? ' done' : '') + (dragId === t.id ? ' dragging' : '')}
                                    draggable
                                    tabIndex={0}
                                    onDragStart={(e) => {
                                        setDragId(t.id);
                                        e.dataTransfer.effectAllowed = 'move';
                                        e.dataTransfer.setData('text/plain', String(t.id));
                                    }}
                                    onDragEnd={endDrag}
                                    onClick={(e) => { if (!(e.target as HTMLElement).closest('.row-done')) onOpen(t.id); }}
                                    onKeyDown={(e) => { if (e.key === 'Enter' && e.target === e.currentTarget) onOpen(t.id); }}
                                >
                                    <div className="board-card-title">
                                        <input type="checkbox" className="row-done" checked={t.is_done} aria-label="Done"
                                            onChange={(e) => onUpdate(t.id, { is_done: e.target.checked })} />
                                        <span>{t.title}</span>
                                    </div>
                                    {t.due_at && <div className={'due' + (t.is_overdue ? ' overdue' : '')}><CalendarIcon /> {dueText(t)}</div>}
                                    {t.description && <div className="board-card-notes">{t.description.slice(0, 90)}</div>}
                                </article>
                            ))}
                            {adding === p && <BoardNewCard priority={p} onCreate={onCreate} onDone={() => onAdding(null)} />}
                        </div>
                        <button type="button" className="board-add" onClick={() => onAdding(p)}><Plus /> New</button>
                    </section>
                );
            })}
        </div>
    );
}

function BoardNewCard({ priority, onCreate, onDone }: { priority: Priority; onCreate: BoardProps['onCreate']; onDone: () => void }) {
    const { toast } = useUi();
    const [title, setTitle] = useState('');
    const input = useRef<HTMLInputElement>(null);

    useEffect(() => input.current?.focus(), []);

    async function submit(event: FormEvent) {
        event.preventDefault();
        if (!title.trim()) return;
        try {
            await onCreate({ title: title.trim(), priority });
            setTitle(''); // keep adding
            input.current?.focus();
        } catch (failure) {
            toast((failure as Error).message);
        }
    }

    return (
        <form className="board-card board-new" autoComplete="off" onSubmit={submit}>
            <input ref={input} type="text" maxLength={150} placeholder="Type a name, press Enter" aria-label="New to-do"
                value={title} onChange={(e) => setTitle(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Escape') onDone(); }}
                onBlur={() => window.setTimeout(() => { if (!input.current?.value.trim()) onDone(); }, 150)} />
        </form>
    );
}

// ---------------------------------------------------------------------------------------------
// side peek
// ---------------------------------------------------------------------------------------------

interface PeekProps {
    todo: Todo | null;
    onClose: () => void;
    onUpdate: (id: number, payload: Partial<Todo>) => Promise<Todo | null>;
    onDelete: (id: number) => void;
}

function TodoPeek({ todo, onClose, onUpdate, onDelete }: PeekProps) {
    const [title, setTitle] = useState('');
    const [description, setDescription] = useState('');
    const [saved, setSaved] = useState('');
    const descTimer = useRef<number | undefined>(undefined);
    const openId = todo?.id ?? null;
    const latest = useRef({ todo, description });
    useEffect(() => {
        latest.current = { todo, description };
    });

    // A different to-do opened: start from its saved text.
    useEffect(() => {
        const current = latest.current.todo;
        setTitle(current?.title ?? '');
        setDescription(current?.description ?? '');
        setSaved('');
    }, [openId]);

    async function save(payload: Partial<Todo>) {
        if (!todo) return;
        setSaved('Saving…');
        const result = await onUpdate(todo.id, payload);
        setSaved(result ? 'Saved' : 'Not saved');
    }

    function saveDescriptionNow() {
        window.clearTimeout(descTimer.current);
        const { todo: current, description: text } = latest.current;
        if (current && (text.trim() || null) !== (current.description ?? null)) {
            onUpdate(current.id, { description: text.trim() || null }).then((r) => setSaved(r ? 'Saved' : 'Not saved'));
        }
    }

    function close() {
        saveDescriptionNow();
        onClose();
    }

    return (
        <Dialog open={!!todo} onClose={close} className={'peek' + (todo?.is_done ? ' done' : '')} labelledBy="peek-title">
            {todo && (
                <>
                    <div className="peek-top">
                        <span className="muted small">To-do</span>
                        <button type="button" className="icon-btn" aria-label="Close" onClick={close}><X /></button>
                    </div>
                    <div className="peek-body">
                        <div className="peek-title-row">
                            <input type="checkbox" aria-label="Done" checked={todo.is_done} onChange={(e) => save({ is_done: e.target.checked })} />
                            <input id="peek-title" className="peek-title" type="text" maxLength={150} aria-label="Title" value={title}
                                onChange={(e) => setTitle(e.target.value)}
                                onBlur={() => {
                                    const next = title.trim();
                                    if (!next) setTitle(todo.title);
                                    else if (next !== todo.title) save({ title: next });
                                }}
                                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); } }} />
                        </div>
                        <div className="props">
                            <label className="prop"><span className="prop-name"><CalendarIcon /> Due</span>
                                <input key={'due' + todo.updated_at} type="datetime-local" defaultValue={todo.due_at ? toLocalInput(todo.due_at) : ''}
                                    onChange={(e) => save({ due_at: fromLocalInput(e.target.value) })} />
                            </label>
                            <label className="prop"><span className="prop-name"><Flag /> Priority</span>
                                <select className={'p-' + todo.priority} value={todo.priority} onChange={(e) => save({ priority: e.target.value as Priority })}>
                                    <option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option>
                                </select>
                            </label>
                            <div className="prop"><span className="prop-name"><CircleDot /> Status</span>
                                <span>
                                    {todo.is_done
                                        ? <><span className="pill p-low">Done</span> <span className="muted small">{todo.completed_at ? fmtDateTime(todo.completed_at) : ''}</span></>
                                        : todo.is_overdue ? <span className="pill p-high">Overdue</span> : <span className="pill">Open</span>}
                                </span>
                            </div>
                            <div className="prop"><span className="prop-name"><History /> Created</span><span className="muted">{fmtDateTime(todo.created_at)}</span></div>
                        </div>
                        <textarea className="peek-desc" rows={8} maxLength={2000} placeholder="Add notes…" aria-label="Notes" value={description}
                            onChange={(e) => {
                                setDescription(e.target.value);
                                setSaved('Saving…');
                                window.clearTimeout(descTimer.current);
                                descTimer.current = window.setTimeout(saveDescriptionNow, 700);
                            }} />
                        <div className="peek-foot">
                            <span className="muted small" aria-live="polite">{saved}</span>
                            <button type="button" className="btn small danger" onClick={() => { window.clearTimeout(descTimer.current); onDelete(todo.id); }}>Delete</button>
                        </div>
                    </div>
                </>
            )}
        </Dialog>
    );
}
