/**
 * Notes: a Notion-style workspace.
 *   - sidebar page tree with sub-pages, pinned pages, search and tag filter
 *   - page view with emoji icon, inline title, tags, block editor and sub-page list
 *   - autosave (no Save button); the URL (/notes/12) is the open page, /notes?new=1 starts a new one
 *
 * The block editor (src/editor) is plain DOM code: it is mounted once into a ref and driven imperatively,
 * and so is the contenteditable title. Everything around them is React state.
 */
import { Fragment, useCallback, useEffect, useRef, useState, type ClipboardEvent, type CSSProperties, type DragEvent, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { SidebarSlot } from '../components/AppLayout';
import { Popover } from '../components/Popover';
import { useUi } from '../context/UiContext';
import { NoteEditor, type NoteEditorInstance } from '../editor/editor.js';
import { api } from '../lib/api';
import { countWords, fmtDateTime, fmtRelative, readingMinutes } from '../lib/format';
import { useShortcuts } from '../lib/shortcuts';
import type { Item, Note, Page } from '../lib/types';
import { ArrowDown, ArrowUp, Copy, CornerDownRight, CornerLeftUp, Ellipsis, FilePlus, ImageIcon, PenLine, Plus, Shuffle, Smile, Star, Trash2 } from '../components/icons';
import { ALL_EMOJIS, COVERS, EMOJI_GROUPS } from '../lib/pageStyle';

const DEFAULT_ICON = '📄';
const EXPANDED_KEY = 'noteit.expanded';

type SaveState = 'idle' | 'saving' | 'saved' | 'error';
type Pages = Map<number, Note>;
interface Dirty { id: number; title: boolean; body: boolean }
type Menu = { kind: 'page' | 'move' | 'emoji' | 'cover'; anchor: HTMLElement } | null;
type DropWhere = 'before' | 'after' | 'inside';

const titleOf = (note: Note | undefined | null) => (note?.title && note.title.trim()) || 'Untitled';
const iconOf = (note: Note | undefined | null) => note?.icon || DEFAULT_ICON;

function childrenOf(pages: Pages, id: number | null): Note[] {
    return [...pages.values()]
        .filter((n) => (n.parent_id ?? null) === id || (id === null && n.parent_id !== null && !pages.has(n.parent_id)))
        .sort((a, b) => (a.position ?? 0) - (b.position ?? 0) || a.id - b.id);
}

function ancestorsOf(pages: Pages, note: Note): Note[] {
    const chain: Note[] = [];
    let parent = note.parent_id !== null ? pages.get(note.parent_id) : undefined;
    while (parent && !chain.includes(parent)) {
        chain.unshift(parent);
        parent = parent.parent_id !== null ? pages.get(parent.parent_id) : undefined;
    }
    return chain;
}

function descendantIds(pages: Pages, id: number): number[] {
    const ids: number[] = [];
    const walk = (pid: number) => childrenOf(pages, pid).forEach((c) => { ids.push(c.id); walk(c.id); });
    walk(id);
    return ids;
}

function readExpanded(): Set<number> {
    try {
        return new Set(JSON.parse(localStorage.getItem(EXPANDED_KEY) || '[]'));
    } catch {
        return new Set();
    }
}

/** The page title as saved: one line, at most 150 characters. */
function titleTextOf(el: HTMLElement | null): string {
    return (el?.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 150);
}

/** What to PATCH for the fields that changed, read from the title and the editor. */
function payloadFor(d: Dirty, titleEl: HTMLElement | null, editor: NoteEditorInstance | null): Partial<Note> {
    const payload: Partial<Note> = {};
    if (d.title) payload.title = titleTextOf(titleEl) || 'Untitled';
    if (d.body && editor) payload.body = editor.getMarkdown();
    return payload;
}

function placeCaretAtEnd(el: HTMLElement) {
    el.focus();
    const range = document.createRange();
    range.selectNodeContents(el);
    range.collapse(false);
    const sel = getSelection();
    sel?.removeAllRanges();
    sel?.addRange(range);
}

export function Notes() {
    const { toast, undoable } = useUi();
    const navigate = useNavigate();
    const [params, setParams] = useSearchParams();
    const routeId = Number(useParams().id) || null;

    const [pages, setPagesState] = useState<Pages>(new Map());
    const [loaded, setLoaded] = useState(false);
    const [currentId, setCurrentId] = useState<number | null>(null);
    const [liveTitle, setLiveTitle] = useState('');
    const [filterText, setFilterText] = useState('');
    const [activeTag, setActiveTag] = useState('');
    const [expanded, setExpanded] = useState<Set<number>>(readExpanded);
    const [saveState, setSaveState] = useState<SaveState>('idle');
    const [saveError, setSaveError] = useState('');
    const [menu, setMenu] = useState<Menu>(null);
    const [moveQuery, setMoveQuery] = useState('');
    const [tagText, setTagText] = useState('');
    // word count while typing (for the open page); otherwise it is counted from the saved text
    const [liveWords, setLiveWords] = useState<{ id: number; count: number } | null>(null);
    // "Edited 5 min ago" moves on by itself
    const [now, setNow] = useState(() => Date.now());
    const wordTimer = useRef<number | undefined>(undefined);

    const titleRef = useRef<HTMLHeadingElement>(null);
    const editorRoot = useRef<HTMLDivElement>(null);
    const slashMenu = useRef<HTMLDivElement>(null);
    const menuButton = useRef<HTMLButtonElement>(null);
    const editor = useRef<NoteEditorInstance | null>(null);

    // Autosave bookkeeping: plain refs, read by event handlers and the save queue.
    const pagesRef = useRef(pages);
    const currentRef = useRef<number | null>(null);
    const dirty = useRef<Dirty | null>(null);
    const saveTimer = useRef<number | undefined>(undefined);
    const queue = useRef<Promise<unknown>>(Promise.resolve());
    const failed = useRef(false);
    const freshId = useRef<number | null>(null);
    const creating = useRef(false);
    const focusTitle = useRef(false);

    const setPages = useCallback((update: (prev: Pages) => Pages) => {
        const next = update(pagesRef.current);
        pagesRef.current = next;
        setPagesState(next);
    }, []);

    const current = currentId !== null ? pages.get(currentId) ?? null : null;

    useEffect(() => {
        localStorage.setItem(EXPANDED_KEY, JSON.stringify([...expanded]));
    }, [expanded]);

    useEffect(() => {
        const timer = window.setInterval(() => setNow(Date.now()), 30_000);
        return () => window.clearInterval(timer);
    }, []);

    // ---- saving -------------------------------------------------------------------------

    /** PATCH one page, after any save already on its way. Updates the local copy. */
    const send = useCallback((id: number, payload: Partial<Note>, onFail?: () => void): Promise<Note | null> => {
        setSaveState('saving');
        const run = queue.current.then(async () => {
            try {
                const response = await api.patch<Item<Note>>('/notes/' + id, payload);
                setPages((prev) => new Map(prev).set(id, response.data));
                failed.current = false;
                if (!dirty.current) setSaveState('saved');
                return response.data;
            } catch (failure) {
                failed.current = true;
                setSaveState('error');
                setSaveError((failure as Error).message);
                toast((failure as Error).message);
                onFail?.();
                return null;
            }
        });
        queue.current = run;
        return run;
    }, [setPages, toast]);

    /** Send the pending title/body change now. Resolves once every queued save has finished. */
    const flush = useCallback((): Promise<unknown> => {
        window.clearTimeout(saveTimer.current);
        const d = dirty.current;
        if (d) {
            const payload = payloadFor(d, titleRef.current, editor.current);
            dirty.current = null;
            send(d.id, payload, () => {
                // on failure, mark the same fields dirty again so a retry resends them
                if (currentRef.current === d.id) {
                    const again = dirty.current ?? { id: d.id, title: false, body: false };
                    dirty.current = { ...again, title: again.title || d.title, body: again.body || d.body };
                }
            });
        }
        return queue.current;
    }, [send]);

    const markDirty = useCallback((field: 'title' | 'body') => {
        const id = currentRef.current;
        if (id === null) return;
        if (!dirty.current || dirty.current.id !== id) dirty.current = { id, title: false, body: false };
        dirty.current[field] = true;
        setSaveState('saving');
        window.clearTimeout(saveTimer.current);
        saveTimer.current = window.setTimeout(flush, 700);
    }, [flush]);

    // ---- the editor: mounted once, destroyed when leaving Notes (after a last save) ---------

    useEffect(() => {
        const instance = NoteEditor(editorRoot.current!, {
            slashMenu: slashMenu.current!,
            onChange: () => {
                markDirty('body');
                window.clearTimeout(wordTimer.current);
                wordTimer.current = window.setTimeout(() => {
                    const id = currentRef.current;
                    if (id !== null && editor.current) setLiveWords({ id, count: countWords(editor.current.getMarkdown()) });
                }, 400);
            },
            onExitTop: () => titleRef.current && placeCaretAtEnd(titleRef.current),
        });
        editor.current = instance;
        return () => {
            flush();
            instance.destroy();
            editor.current = null;
        };
    }, [flush, markDirty]);

    // Closing the tab: last chance to save (keepalive), and a warning if the last save failed.
    useEffect(() => {
        const onPageHide = () => {
            const d = dirty.current;
            if (!d) return;
            api.patch('/notes/' + d.id, payloadFor(d, titleRef.current, editor.current), { keepalive: true }).catch(() => {});
            dirty.current = null;
        };
        const onBeforeUnload = (event: BeforeUnloadEvent) => {
            if (failed.current) event.preventDefault();
        };
        window.addEventListener('pagehide', onPageHide);
        window.addEventListener('beforeunload', onBeforeUnload);
        return () => {
            window.removeEventListener('pagehide', onPageHide);
            window.removeEventListener('beforeunload', onBeforeUnload);
        };
    }, []);

    // ---- loading and opening pages --------------------------------------------------------

    useEffect(() => {
        let cancelled = false;
        api.get<Page<Note>>('/notes?per_page=500')
            .then((response) => { if (!cancelled) setPages(() => new Map(response.data.map((n) => [n.id, n]))); })
            .catch((failure: Error) => toast(failure.message))
            .finally(() => { if (!cancelled) setLoaded(true); });
        return () => { cancelled = true; };
    }, [setPages, toast]);

    const createPage = useCallback(async (parentId: number | null = null) => {
        if (creating.current) return; // a double click or a repeated Enter makes one page, not several
        creating.current = true;
        await flush();
        try {
            const response = await api.post<Item<Note>>('/notes', { title: 'Untitled', parent_id: parentId });
            setPages((prev) => new Map(prev).set(response.data.id, response.data));
            if (parentId) setExpanded((set) => new Set(set).add(parentId));
            freshId.current = response.data.id;
            navigate('/notes/' + response.data.id);
        } catch (failure) {
            toast((failure as Error).message);
        } finally {
            creating.current = false;
        }
    }, [flush, navigate, setPages, toast]);

    // /notes?new=1 (quick search "New page") starts a new top-level page.
    const wantsNew = params.has('new');
    useEffect(() => {
        if (!loaded || !wantsNew) return;
        // A one-shot command in the URL: act on it, then remove it from the URL.
        // eslint-disable-next-line react-hooks/set-state-in-effect
        createPage(null);
        setParams((p) => { p.delete('new'); return p; }, { replace: true });
    }, [loaded, wantsNew, setParams, createPage]);

    // Open the page in the URL; /notes on its own opens the first pinned or top-level page.
    useEffect(() => {
        if (!loaded || wantsNew) return;
        const all = pagesRef.current;
        if (routeId === null) {
            if (creating.current) return; // a new page is on its way
            const first = [...all.values()].find((n) => n.is_pinned) ?? childrenOf(all, null)[0];
            if (first) navigate('/notes/' + first.id, { replace: true });
            else {
                flush();
                currentRef.current = null;
                setCurrentId(null);
            }
            return;
        }

        flush(); // the previous page: reads the title and editor before they change
        const note = all.get(routeId);
        currentRef.current = note ? note.id : null;
        setCurrentId(note ? note.id : null);
        setMenu(null);
        failed.current = false;
        setSaveState('idle');
        if (!note) return;

        const fresh = freshId.current === note.id;
        const shownTitle = fresh && note.title === 'Untitled' ? '' : note.title;
        if (titleRef.current) titleRef.current.textContent = shownTitle;
        setLiveTitle(shownTitle);
        editor.current?.setMarkdown(note.body || '');
        setExpanded((set) => {
            const ancestors = ancestorsOf(all, note).map((a) => a.id).filter((id) => !set.has(id));
            return ancestors.length ? new Set([...set, ...ancestors]) : set;
        });
        window.scrollTo(0, 0);
        if (fresh) {
            freshId.current = null;
            focusTitle.current = true; // once the page is shown (see below)
        }
    }, [routeId, loaded, wantsNew, navigate, flush]);

    // A new page: put the caret in its title once the article is visible.
    useEffect(() => {
        if (focusTitle.current && currentId !== null) {
            focusTitle.current = false;
            titleRef.current?.focus();
        }
    }, [currentId]);

    useEffect(() => {
        document.title = (current ? (liveTitle || 'Untitled') : 'Notes') + ' · NoteIt';
    }, [current, liveTitle]);

    // ---- page actions -----------------------------------------------------------------------

    /** Change a field straight away on screen, then save it. */
    function change(payload: Partial<Note>) {
        if (!current) return Promise.resolve(null);
        setPages((prev) => new Map(prev).set(current.id, { ...current, ...payload }));
        return send(current.id, payload);
    }

    function togglePin() {
        if (!current) return;
        const pinned = !current.is_pinned;
        change({ is_pinned: pinned }).then((saved) => saved && toast(pinned ? 'Pinned to sidebar' : 'Unpinned'));
    }

    function addTag(event: ReactKeyboardEvent<HTMLInputElement>) {
        if (!current) return;
        const tags = current.tags ?? [];
        if (event.key === 'Enter' || event.key === ',') {
            event.preventDefault();
            const tag = tagText.trim().replace(/^#/, '').toLowerCase();
            if (!tag) return;
            if (tags.length >= 10) { toast('A page can have at most 10 tags.'); return; }
            setTagText('');
            if (!tags.includes(tag)) change({ tags: [...tags, tag].sort() });
        } else if (event.key === 'Backspace' && tagText === '' && tags.length) {
            change({ tags: tags.slice(0, -1) });
        }
    }

    function move(parentId: number | null) {
        setMenu(null);
        if (!current) return;
        if (parentId) setExpanded((set) => new Set(set).add(parentId));
        change({ parent_id: parentId }).then((saved) => {
            if (saved) toast('Moved to ' + (parentId ? titleOf(pagesRef.current.get(parentId)) : 'top level'));
        });
    }

    async function deletePage(note: Note | null = current) {
        if (!note) return;
        setMenu(null);
        await flush();
        const all = pagesRef.current;
        const ids = [note.id, ...descendantIds(all, note.id)];
        const viewingDeleted = currentRef.current !== null && ids.includes(currentRef.current);
        const removed = ids.map((id) => all.get(id)).filter((n): n is Note => !!n);
        const message = ids.length > 1
            ? `Deleted "${titleOf(note)}" and ${ids.length - 1} sub-page${ids.length === 2 ? '' : 's'}`
            : `Deleted "${titleOf(note)}"`;

        // hide the page (and its sub-pages) until the delete is final
        setPages((prev) => {
            const next = new Map(prev);
            ids.forEach((id) => next.delete(id));
            return next;
        });
        if (viewingDeleted) {
            dirty.current = null;
            currentRef.current = null;
            const left = pagesRef.current;
            const next = (note.parent_id !== null ? left.get(note.parent_id) : undefined) ?? childrenOf(left, null)[0];
            navigate(next ? '/notes/' + next.id : '/notes', { replace: true });
        }

        undoable(message, {
            commit: (keepalive) => api.del('/notes/' + note.id, { keepalive }),
            undo: () => {
                setPages((prev) => {
                    const restored = new Map(prev);
                    removed.forEach((page) => restored.set(page.id, page));
                    return restored;
                });
                if (viewingDeleted) navigate('/notes/' + note.id);
            },
        });
    }

    // ---- the page tree: order, rename, duplicate ---------------------------------------------

    /** Put `ids` under `parentId` in that order: shown at once, saved in one request, undone on failure. */
    const reorder = useCallback(async (parentId: number | null, ids: number[]) => {
        const before = pagesRef.current;
        setPages((prev) => {
            const next = new Map(prev);
            ids.forEach((id, position) => {
                const page = next.get(id);
                if (page) next.set(id, { ...page, parent_id: parentId, position });
            });
            return next;
        });
        if (parentId !== null) setExpanded((set) => (set.has(parentId) ? set : new Set(set).add(parentId)));
        try {
            const response = await api.post<{ data: Note[] }>('/notes/reorder', { parent_id: parentId, ids });
            setPages((prev) => {
                const next = new Map(prev);
                response.data.forEach((page) => next.set(page.id, { ...(next.get(page.id) ?? page), parent_id: page.parent_id, position: page.position }));
                return next;
            });
        } catch (failure) {
            setPages(() => before);
            toast((failure as Error).message);
        }
    }, [setPages, toast]);

    /** Drag and drop in the tree: before / after a page, or inside it. */
    function dropPage(dragId: number, targetId: number, where: DropWhere) {
        const all = pagesRef.current;
        const target = all.get(targetId);
        if (!target || dragId === targetId || descendantIds(all, dragId).includes(targetId)) return;
        if (where === 'inside') {
            reorder(target.id, [...childrenOf(all, target.id).map((n) => n.id).filter((id) => id !== dragId), dragId]);
            return;
        }
        const siblings = childrenOf(all, target.parent_id).map((n) => n.id).filter((id) => id !== dragId);
        siblings.splice(siblings.indexOf(targetId) + (where === 'after' ? 1 : 0), 0, dragId);
        reorder(target.parent_id, siblings);
    }

    /** Move up / down among its siblings (the keyboard way to reorder). */
    function stepPage(note: Note, step: -1 | 1) {
        const ids = childrenOf(pagesRef.current, note.parent_id).map((n) => n.id);
        const from = ids.indexOf(note.id);
        const to = from + step;
        if (from < 0 || to < 0 || to >= ids.length) return;
        [ids[from], ids[to]] = [ids[to], ids[from]];
        reorder(note.parent_id, ids);
    }

    function renamePage(note: Note, title: string) {
        const next = title.trim().slice(0, 150);
        if (!next || next === note.title) return;
        if (note.id === currentRef.current && titleRef.current) {
            // the open page: change the title on the page too, and save it like typing would
            titleRef.current.textContent = next;
            setLiveTitle(next);
            markDirty('title');
            flush();
            return;
        }
        setPages((prev) => new Map(prev).set(note.id, { ...note, title: next }));
        send(note.id, { title: next });
    }

    async function duplicatePage(note: Note) {
        await flush();
        const source = pagesRef.current.get(note.id) ?? note;
        try {
            const response = await api.post<Item<Note>>('/notes', {
                title: (titleOf(source) + ' (copy)').slice(0, 150), body: source.body, icon: source.icon, cover: source.cover,
                tags: source.tags ?? [], parent_id: source.parent_id,
            });
            const copy = response.data;
            setPages((prev) => new Map(prev).set(copy.id, copy));
            const ids = childrenOf(pagesRef.current, source.parent_id).map((n) => n.id).filter((id) => id !== copy.id);
            ids.splice(ids.indexOf(source.id) + 1, 0, copy.id);
            await reorder(source.parent_id, ids);
            toast('Duplicated "' + titleOf(source) + '"');
            navigate('/notes/' + copy.id);
        } catch (failure) {
            toast((failure as Error).message);
        }
    }

    // ---- title ------------------------------------------------------------------------------

    function onTitleKeyDown(event: ReactKeyboardEvent) {
        if (event.key === 'Enter' || event.key === 'ArrowDown') {
            event.preventDefault();
            editor.current?.enterFromTitle();
        }
    }

    function onTitlePaste(event: ClipboardEvent) {
        event.preventDefault();
        const text = event.clipboardData.getData('text/plain').replace(/\s+/g, ' ');
        document.execCommand('insertText', false, text);
    }

    function onTitleInput() {
        const el = titleRef.current;
        if (el && el.textContent === '') el.innerHTML = '';
        setLiveTitle(titleTextOf(el));
        markDirty('title');
    }

    // ---- shortcuts ------------------------------------------------------------------------

    useEffect(() => {
        const onKeyDown = (event: KeyboardEvent) => {
            // Cmd/Ctrl + S: save now (the page also saves by itself)
            if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's' && !event.shiftKey) {
                event.preventDefault();
                flush().then(() => currentRef.current !== null && !failed.current && toast('Saved'));
            }
        };
        document.addEventListener('keydown', onKeyDown);
        return () => document.removeEventListener('keydown', onKeyDown);
    }, [flush, toast]);

    useShortcuts([
        { keys: 'n', label: 'New page', run: () => createPage(null), group: 'Notes' },
        { keys: 'e', label: 'Continue writing (caret at the end)', run: () => current && editor.current?.focusEnd(), group: 'Notes' },
        { keys: '⌘ S', label: 'Save now', run: null, group: 'Notes' },
        { keys: '/', label: 'Block menu (on an empty line)', run: null, group: 'Editor' },
        { keys: '⌘ B', label: 'Bold', run: null, group: 'Editor' },
        { keys: '⌘ I', label: 'Italic', run: null, group: 'Editor' },
        { keys: '⌘ E', label: 'Inline code', run: null, group: 'Editor' },
        { keys: '⌘ K', label: 'Link (with text selected)', run: null, group: 'Editor' },
        { keys: '⌘ ⇧ S', label: 'Strikethrough', run: null, group: 'Editor' },
    ]);

    // ---- render -----------------------------------------------------------------------------

    const liveName = (note: Note) => (note.id === currentId ? liveTitle || 'Untitled' : titleOf(note));
    const allTags = [...new Set([...pages.values()].flatMap((n) => n.tags ?? []))].sort();
    const kids = current ? childrenOf(pages, current.id) : [];
    const saveLabel = { saving: 'Saving…', saved: 'Saved', error: 'Not saved – click to retry', idle: '' }[saveState];
    const words = current ? (liveWords?.id === current.id ? liveWords.count : countWords(current.body ?? '')) : 0;

    return (
        <>
            <SidebarSlot>
                <PageTree
                    pages={pages}
                    loaded={loaded}
                    currentId={currentId}
                    liveName={liveName}
                    filterText={filterText}
                    onFilterText={setFilterText}
                    tags={allTags}
                    activeTag={activeTag}
                    onTag={(tag) => setActiveTag(tag === activeTag ? '' : tag)}
                    expanded={expanded}
                    onToggle={(id) => setExpanded((set) => {
                        const next = new Set(set);
                        if (next.has(id)) next.delete(id); else next.add(id);
                        return next;
                    })}
                    onCreate={createPage}
                    onDrop={dropPage}
                    onStep={stepPage}
                    onRename={renamePage}
                    onDuplicate={duplicatePage}
                    onDelete={deletePage}
                    onTopLevel={(note) => reorder(null, [...childrenOf(pagesRef.current, null).map((n) => n.id), note.id])}
                />
            </SidebarSlot>

            <div className="page-bar">
                <nav className="crumbs" aria-label="Breadcrumb">
                    {current && [...ancestorsOf(pages, current), current].map((n, i) => (
                        <Fragment key={n.id}>
                            {i > 0 && <span className="crumb-sep">/</span>}
                            <Link to={'/notes/' + n.id} className="crumb">{iconOf(n)} {liveName(n)}</Link>
                        </Fragment>
                    ))}
                </nav>
                {current && (
                    <span className="page-info" title={'Created ' + fmtDateTime(current.created_at) + ' · Last edited ' + fmtDateTime(current.updated_at)}>
                        {words.toLocaleString()} word{words === 1 ? '' : 's'}
                        {words > 0 && <span className="page-info-extra"> · {readingMinutes(words)} min read</span>}
                        <span className="page-info-extra"> · Edited {fmtRelative(current.updated_at, now)}</span>
                    </span>
                )}
                <span className={'save-status ' + saveState} aria-live="polite" title={saveState === 'error' ? saveError : ''}
                    onClick={() => { if (failed.current) flush(); }}>{saveLabel}</span>
                {current && (
                    <>
                        <button type="button" className={'icon-btn' + (current.is_pinned ? ' on' : '')} aria-pressed={current.is_pinned}
                            title={current.is_pinned ? 'Unpin from sidebar' : 'Pin to sidebar'} onClick={togglePin}>
                            <Star fill={current.is_pinned ? 'currentColor' : 'none'} />
                        </button>
                        <button ref={menuButton} type="button" className="icon-btn" title="More" aria-haspopup="menu"
                            onClick={(e) => setMenu(menu?.kind === 'page' ? null : { kind: 'page', anchor: e.currentTarget })}><Ellipsis /></button>
                    </>
                )}
            </div>

            {loaded && !current && (
                <div className="empty-state">
                    <div className="empty-emoji">📝</div>
                    <h2>No page selected</h2>
                    <p className="muted">Pick a page from the sidebar or start a new one.</p>
                    <button type="button" className="btn primary" onClick={() => createPage(null)}><Plus /> New page</button>
                </div>
            )}

            {!loaded && (
                <div className="page sk-page" aria-busy="true" aria-label="Loading page">
                    <span className="sk icon" /><span className="sk title" />
                    {['90%', '75%', '82%', '40%'].map((w) => <span key={w} className="sk" style={{ '--w': w } as CSSProperties} />)}
                </div>
            )}

            {/* Always in the DOM: the editor instance lives as long as this page. */}
            <article className={'page' + (current?.cover ? ' has-cover' : '')} hidden={!current}>
                {current?.cover && (
                    <div className={'page-cover cover-' + current.cover}>
                        <div className="cover-actions">
                            <button type="button" onClick={(e) => setMenu(menu?.kind === 'cover' ? null : { kind: 'cover', anchor: e.currentTarget })}>Change cover</button>
                            <button type="button" onClick={() => change({ cover: null })}>Remove</button>
                        </div>
                    </div>
                )}
                <div className="note-head">
                    {current?.icon && (
                        <button type="button" className="page-icon" title="Change icon" aria-label="Change icon"
                            onClick={(e) => setMenu(menu?.kind === 'emoji' ? null : { kind: 'emoji', anchor: e.currentTarget })}>{current.icon}</button>
                    )}
                    <div className="head-actions">
                        {!current?.icon && (
                            <button type="button" className="ghost-action"
                                onClick={(e) => setMenu(menu?.kind === 'emoji' ? null : { kind: 'emoji', anchor: e.currentTarget })}><Smile /> Add icon</button>
                        )}
                        {!current?.cover && (
                            <button type="button" className="ghost-action"
                                onClick={(e) => setMenu(menu?.kind === 'cover' ? null : { kind: 'cover', anchor: e.currentTarget })}><ImageIcon /> Add cover</button>
                        )}
                    </div>
                    <h1 ref={titleRef} className="page-title" contentEditable suppressContentEditableWarning spellCheck
                        data-placeholder="Untitled"
                        onKeyDown={onTitleKeyDown} onPaste={onTitlePaste} onInput={onTitleInput} onBlur={() => flush()} />

                    <div className="page-props">
                        <span className="prop-label">Tags</span>
                        <div className="chips">
                            {(current?.tags ?? []).map((t) => (
                                <span key={t} className="chip tag">#{t}
                                    <button type="button" aria-label={'Remove tag ' + t}
                                        onClick={() => current && change({ tags: (current.tags ?? []).filter((x) => x !== t) })}>×</button>
                                </span>
                            ))}
                        </div>
                        <input className="tag-input" type="text" maxLength={40} placeholder="Add a tag…" aria-label="Add a tag" list="tag-options"
                            value={tagText} onChange={(e) => setTagText(e.target.value)} onKeyDown={addTag} />
                        <datalist id="tag-options">{allTags.map((t) => <option key={t} value={t} />)}</datalist>
                    </div>
                </div>

                <div ref={editorRoot} className="editor" aria-label="Page content" />

                {kids.length > 0 && (
                    <section className="subpages">
                        <div className="sb-label">Sub-pages</div>
                        <ul>
                            {kids.map((k) => <li key={k.id}><Link to={'/notes/' + k.id}>{iconOf(k)} <span>{titleOf(k)}</span></Link></li>)}
                        </ul>
                    </section>
                )}
                <button type="button" className="ghost-action add-subpage" onClick={() => current && createPage(current.id)}><Plus /> Add a sub-page</button>
            </article>

            <div ref={slashMenu} className="menu slash-menu" role="listbox" hidden />

            {menu?.kind === 'page' && current && (
                <Popover anchor={menu.anchor} align="right" role="menu" onClose={() => setMenu(null)}>
                    <button type="button" role="menuitem" onClick={() => { setMenu(null); createPage(current.id); }}><FilePlus /> Add sub-page</button>
                    <button type="button" role="menuitem" onClick={() => { setMoveQuery(''); setMenu({ kind: 'move', anchor: menu.anchor }); }}><CornerDownRight /> Move to…</button>
                    <button type="button" role="menuitem" className="danger" onClick={() => deletePage()}><Trash2 /> Delete</button>
                    <div className="menu-meta">Created {fmtDateTime(current.created_at)}<br />Last edited {fmtDateTime(current.updated_at)}</div>
                </Popover>
            )}

            {menu?.kind === 'move' && current && (
                <Popover anchor={menu.anchor} align="right" className="move-menu" onClose={() => setMenu(null)}>
                    <input type="search" placeholder="Move page to…" aria-label="Move page to" autoFocus
                        value={moveQuery} onChange={(e) => setMoveQuery(e.target.value)} />
                    <div className="menu-scroll">
                        <MoveTargets pages={pages} current={current} query={moveQuery} onMove={move} />
                    </div>
                </Popover>
            )}

            {menu?.kind === 'emoji' && current && (
                <Popover anchor={menu.anchor} className="emoji-picker" onClose={() => setMenu(null)}>
                    <EmojiPicker hasIcon={!!current.icon} onPick={(icon) => { setMenu(null); change({ icon }); }} />
                </Popover>
            )}

            {menu?.kind === 'cover' && current && (
                <Popover anchor={menu.anchor} align={current.cover ? 'right' : 'left'} className="cover-picker" onClose={() => setMenu(null)}>
                    <div className="menu-title">Cover</div>
                    <div className="cover-grid">
                        {COVERS.map((c) => (
                            <button key={c} type="button" className={'cover-swatch cover-' + c + (current.cover === c ? ' current' : '')}
                                aria-label={c + ' cover'} aria-pressed={current.cover === c} title={c}
                                onClick={() => { setMenu(null); change({ cover: c }); }} />
                        ))}
                    </div>
                </Popover>
            )}
        </>
    );
}

/** Page icon picker: search by keyword, grouped emoji, a random pick, and remove. */
function EmojiPicker({ hasIcon, onPick }: { hasIcon: boolean; onPick: (icon: string | null) => void }) {
    const [query, setQuery] = useState('');
    const q = query.trim().toLowerCase();
    const groups = q
        ? [{ name: 'Results', items: EMOJI_GROUPS.flatMap((g) => g.items).filter(([, words]) => words.includes(q)) }]
        : EMOJI_GROUPS;
    return (
        <>
            <div className="emoji-top">
                <input type="search" placeholder="Search icons…" aria-label="Search icons" autoFocus value={query} onChange={(e) => setQuery(e.target.value)} />
                <button type="button" className="icon-btn" title="Random icon" aria-label="Random icon"
                    onClick={() => onPick(ALL_EMOJIS[Math.floor(Math.random() * ALL_EMOJIS.length)])}><Shuffle /></button>
            </div>
            <div className="emoji-scroll">
                {groups.map((g) => (
                    <section key={g.name}>
                        <div className="menu-title">{g.name}</div>
                        {g.items.length ? (
                            <div className="emoji-grid">
                                {g.items.map(([e, words]) => (
                                    <button key={e} type="button" aria-label={words.split(' ')[0]} title={words.split(' ')[0]} onClick={() => onPick(e)}>{e}</button>
                                ))}
                            </div>
                        ) : <div className="menu-empty">No icons match “{query}”.</div>}
                    </section>
                ))}
            </div>
            {hasIcon && <button type="button" className="btn small ghost emoji-remove" onClick={() => onPick(null)}>Remove icon</button>}
        </>
    );
}

// ---------------------------------------------------------------------------------------------
// sidebar: search, tags, pinned pages and the page tree
// ---------------------------------------------------------------------------------------------

interface TreeProps {
    pages: Pages;
    loaded: boolean;
    currentId: number | null;
    liveName: (note: Note) => string;
    filterText: string;
    onFilterText: (text: string) => void;
    tags: string[];
    activeTag: string;
    onTag: (tag: string) => void;
    expanded: Set<number>;
    onToggle: (id: number) => void;
    onCreate: (parentId: number | null) => void;
    onDrop: (dragId: number, targetId: number, where: DropWhere) => void;
    onStep: (note: Note, step: -1 | 1) => void;
    onRename: (note: Note, title: string) => void;
    onDuplicate: (note: Note) => void;
    onDelete: (note: Note) => void;
    onTopLevel: (note: Note) => void;
}

/** What the tree shares with every row: the page being dragged, where it would land, the row being renamed, the open menu. */
interface TreeUi {
    dragId: number | null;
    setDragId: (id: number | null) => void;
    hint: { id: number; where: DropWhere } | null;
    setHint: (hint: { id: number; where: DropWhere } | null) => void;
    renamingId: number | null;
    setRenamingId: (id: number | null) => void;
    openMenu: (note: Note, anchor: HTMLElement) => void;
}

function PageTree(treeProps: TreeProps) {
    const { pages, loaded, filterText, onFilterText, tags, activeTag, onTag, onCreate } = treeProps;
    const [dragId, setDragId] = useState<number | null>(null);
    const [hint, setHint] = useState<TreeUi['hint']>(null);
    const [renamingId, setRenamingId] = useState<number | null>(null);
    const [rowMenu, setRowMenu] = useState<{ note: Note; anchor: HTMLElement } | null>(null);
    const props = { ...treeProps, dragId, setDragId, hint, setHint, renamingId, setRenamingId, openMenu: (note: Note, anchor: HTMLElement) => setRowMenu({ note, anchor }) };
    const filtering = filterText.trim() || activeTag;
    const pinned = [...pages.values()].filter((n) => n.is_pinned).sort((a, b) => titleOf(a).localeCompare(titleOf(b)));

    let label = 'Pages';
    let rows: ReactNode;
    if (!loaded) {
        rows = ['70%', '55%', '62%'].map((w) => (
            <li key={w} className="sk-tree" aria-hidden="true"><span className="sk round" /><span className="sk" style={{ '--w': w } as CSSProperties} /></li>
        ));
    } else if (filtering) {
        const q = filterText.trim().toLowerCase();
        const results = [...pages.values()]
            .filter((n) => !activeTag || (n.tags ?? []).includes(activeTag))
            .filter((n) => !q || titleOf(n).toLowerCase().includes(q) || (n.body || '').toLowerCase().includes(q))
            .sort((a, b) => (b.updated_at || '').localeCompare(a.updated_at || ''));
        label = results.length + (results.length === 1 ? ' result' : ' results');
        rows = results.length ? results.map((n) => <TreeRow key={n.id} note={n} depth={0} withChildren={false} {...props} />)
            : <li className="tree-empty">No pages match.</li>;
    } else {
        const roots = childrenOf(pages, null);
        rows = roots.length ? roots.map((n) => <TreeRow key={n.id} note={n} depth={0} withChildren {...props} />)
            : <li className="tree-empty">No pages yet.</li>;
    }

    return (
        <>
            <div className="sb-search">
                <input type="search" placeholder="Search pages…" aria-label="Search pages" value={filterText} onChange={(e) => onFilterText(e.target.value)} />
            </div>

            {tags.length > 0 && (
                <div className="chips sb-tags" aria-label="Filter by tag">
                    {['', ...tags].map((tag) => (
                        <button key={tag || '*'} type="button" className={'chip' + (tag === activeTag ? ' active' : '')} onClick={() => onTag(tag)}>
                            {tag ? '#' + tag : 'All'}
                        </button>
                    ))}
                </div>
            )}

            {pinned.length > 0 && !filtering && (
                <div className="sb-section">
                    <div className="sb-label">Pinned</div>
                    <ul className="tree">
                        {pinned.map((n) => <TreeRow key={n.id} note={n} depth={0} withChildren={false} {...props} />)}
                    </ul>
                </div>
            )}

            <div className="sb-section">
                <div className="sb-label">
                    <span>{label}</span>
                    <button type="button" className="icon-btn" title="New page" aria-label="New page" onClick={() => onCreate(null)}><Plus /></button>
                </div>
                <ul className="tree" aria-label="Pages">{rows}</ul>
                <button type="button" className="tree-add" onClick={() => onCreate(null)}><Plus /> New page</button>
            </div>

            {rowMenu && (() => {
                const note = pages.get(rowMenu.note.id) ?? rowMenu.note;
                const siblings = childrenOf(pages, note.parent_id);
                const at = siblings.findIndex((n) => n.id === note.id);
                const run = (action: () => void) => () => { setRowMenu(null); action(); };
                return (
                    <Popover anchor={rowMenu.anchor} align="right" role="menu" className="tree-menu" onClose={() => setRowMenu(null)}>
                        <button type="button" role="menuitem" onClick={run(() => setRenamingId(note.id))}><PenLine /> Rename</button>
                        <button type="button" role="menuitem" onClick={run(() => treeProps.onDuplicate(note))}><Copy /> Duplicate</button>
                        <button type="button" role="menuitem" onClick={run(() => onCreate(note.id))}><FilePlus /> Add page inside</button>
                        <div className="menu-sep" />
                        <button type="button" role="menuitem" disabled={at <= 0} onClick={run(() => treeProps.onStep(note, -1))}><ArrowUp /> Move up</button>
                        <button type="button" role="menuitem" disabled={at < 0 || at >= siblings.length - 1} onClick={run(() => treeProps.onStep(note, 1))}><ArrowDown /> Move down</button>
                        {note.parent_id !== null && (
                            <button type="button" role="menuitem" onClick={run(() => treeProps.onTopLevel(note))}><CornerLeftUp /> Move to top level</button>
                        )}
                        <div className="menu-sep" />
                        <button type="button" role="menuitem" className="danger" onClick={run(() => treeProps.onDelete(note))}><Trash2 /> Delete</button>
                    </Popover>
                );
            })()}
        </>
    );
}

function TreeRow({ note, depth, withChildren, ...props }: TreeProps & TreeUi & { note: Note; depth: number; withChildren: boolean }) {
    const { pages, currentId, liveName, expanded, onToggle, onCreate, dragId, setDragId, hint, setHint, renamingId, setRenamingId } = props;
    const navigate = useNavigate();
    const kids = withChildren ? childrenOf(pages, note.id) : [];
    const open = expanded.has(note.id);
    const name = liveName(note);
    // only the full tree can be rearranged (not the pinned list or search results)
    const movable = withChildren;
    const canDropHere = dragId !== null && dragId !== note.id && !descendantIds(pages, dragId).includes(note.id);
    const where = hint?.id === note.id ? hint.where : null;

    function onDragOver(event: DragEvent<HTMLDivElement>) {
        if (!movable || !canDropHere) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = 'move';
        const box = event.currentTarget.getBoundingClientRect();
        const y = (event.clientY - box.top) / box.height;
        const next: DropWhere = y < .28 ? 'before' : y > .72 ? 'after' : 'inside';
        if (where !== next) setHint({ id: note.id, where: next });
    }

    return (
        <li>
            <div className={'tree-row' + (note.id === currentId ? ' active' : '') + (dragId === note.id ? ' dragging' : '') + (where ? ' drop-' + where : '')}
                style={{ '--depth': depth } as CSSProperties} title={name}
                draggable={movable && renamingId !== note.id}
                onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(note.id)); setDragId(note.id); }}
                onDragEnd={() => { setDragId(null); setHint(null); }}
                onDragOver={onDragOver}
                onDragLeave={(e) => { if (where && !e.currentTarget.contains(e.relatedTarget as Node)) setHint(null); }}
                onDrop={(e) => {
                    e.preventDefault();
                    if (dragId !== null && where) props.onDrop(dragId, note.id, where);
                    setDragId(null);
                    setHint(null);
                }}
                onClick={() => renamingId !== note.id && navigate('/notes/' + note.id)}
                onContextMenu={(e) => { e.preventDefault(); props.openMenu(note, e.currentTarget); }}>
                <button type="button" className={'tree-caret' + (open ? ' open' : '') + (kids.length || !withChildren ? '' : ' leaf')}
                    aria-label={open ? 'Collapse' : 'Expand'} aria-expanded={open} hidden={!withChildren}
                    onClick={(e) => { e.stopPropagation(); onToggle(note.id); }}>▸</button>
                <span className="tree-icon">{iconOf(note)}</span>
                {renamingId === note.id ? (
                    <input className="tree-rename" type="text" maxLength={150} defaultValue={name} aria-label="Page name" autoFocus
                        onFocus={(e) => e.currentTarget.select()}
                        onClick={(e) => e.stopPropagation()}
                        onKeyDown={(e) => {
                            if (e.key === 'Enter') e.currentTarget.blur();
                            if (e.key === 'Escape') { e.currentTarget.value = name; e.currentTarget.blur(); }
                        }}
                        onBlur={(e) => { props.onRename(note, e.currentTarget.value); setRenamingId(null); }} />
                ) : (
                    <span className="tree-title" onDoubleClick={(e) => { e.stopPropagation(); setRenamingId(note.id); }}>{name}</span>
                )}
                <button type="button" className="tree-act" title="Rename, duplicate, move…" aria-label={'More actions for ' + name} aria-haspopup="menu"
                    onClick={(e) => { e.stopPropagation(); props.openMenu(note, e.currentTarget); }}><Ellipsis /></button>
                <button type="button" className="tree-act" title="Add a page inside" aria-label="Add a page inside"
                    onClick={(e) => { e.stopPropagation(); onCreate(note.id); }}><Plus /></button>
            </div>
            {withChildren && open && (kids.length
                ? <ul>{kids.map((k) => <TreeRow key={k.id} note={k} depth={depth + 1} withChildren {...props} />)}</ul>
                : <div className="tree-empty" style={{ '--depth': depth + 1 } as CSSProperties}>No pages inside</div>)}
        </li>
    );
}

function MoveTargets({ pages, current, query, onMove }: { pages: Pages; current: Note; query: string; onMove: (parentId: number | null) => void }) {
    const blocked = new Set([current.id, ...descendantIds(pages, current.id)]);
    const q = query.trim().toLowerCase();
    const options = [...pages.values()]
        .filter((n) => !blocked.has(n.id) && (!q || titleOf(n).toLowerCase().includes(q)))
        .sort((a, b) => titleOf(a).localeCompare(titleOf(b)));

    return (
        <>
            {current.parent_id !== null && <button type="button" onClick={() => onMove(null)}>🏠 Top level (no parent)</button>}
            {options.length ? options.map((n) => (
                <button key={n.id} type="button" className={n.id === current.parent_id ? 'current' : ''} onClick={() => onMove(n.id)}>
                    {iconOf(n)} {titleOf(n)}
                </button>
            )) : <div className="menu-empty">No other pages</div>}
        </>
    );
}
