/**
 * Quick search / command palette: ⌘K (Ctrl+K on Windows/Linux) or the "Search" button in the sidebar.
 * Empty box: shortcuts (new page, new to-do, …). Typing: GET /api/v1/search over pages, to-dos and events.
 * ↑/↓ move, Enter opens, Esc closes.
 */
(function () {
    'use strict';

    const { api, qs, esc, dayKey, fmtDay, fmtDateTime, debounce, shortcut, showShortcuts } = NoteIt;
    const $ = (id) => document.getElementById(id);
    const dialog = $('palette');
    if (!dialog) return;

    const input = $('palette-q');
    const list = $('palette-list');
    const isMac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

    document.querySelectorAll('[data-mod-key]').forEach((node) => { node.textContent = isMac ? '⌘K' : 'Ctrl K'; });

    const ACTIONS = [
        { icon: '📝', title: 'New page', meta: 'Notes', href: '/notes?new=1', words: 'new page note create add' },
        { icon: '☑️', title: 'New to-do', meta: 'To-dos', href: '/todos?new=1', words: 'new todo task create add' },
        { icon: '📅', title: 'New event', meta: 'Calendar', href: '/calendar?new=1', words: 'new event meeting create add' },
        { icon: '🏠', title: 'Go to Dashboard', href: '/dashboard', words: 'home dashboard' },
        { icon: '📝', title: 'Go to Notes', href: '/notes', words: 'notes pages' },
        { icon: '☑️', title: 'Go to To-dos', href: '/todos', words: 'todos tasks' },
        { icon: '📅', title: 'Go to Calendar', href: '/calendar', words: 'calendar events' },
        { icon: '⌨️', title: 'Keyboard shortcuts', meta: '?', run: () => showShortcuts(), words: 'keyboard shortcuts keys help' },
        { icon: '🌓', title: 'Change theme', meta: 'System / light / dark', run: () => $('theme-toggle')?.click(), words: 'theme dark light mode' },
    ];

    let items = [];       // what is listed, in order: { icon, title, meta, href | run, done }
    let selected = 0;
    let requestNo = 0;    // ignore answers to older queries

    /** Title with the query's matches marked (text is escaped first). */
    function highlight(text, query) {
        const safe = esc(text);
        if (!query) return safe;
        const pattern = esc(query).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        return safe.replace(new RegExp(pattern, 'ig'), (m) => `<mark>${m}</mark>`);
    }

    function render(groups, query) {
        items = groups.flatMap((g) => g.items);
        selected = Math.min(selected, Math.max(items.length - 1, 0));
        if (!items.length) {
            list.innerHTML = `<li class="palette-empty">No results for “${esc(query)}”</li>`;
            return;
        }
        let index = 0;
        list.innerHTML = groups.filter((g) => g.items.length).map((g) => `
            <li class="palette-group" role="presentation">${esc(g.label)}</li>
            ${g.items.map((item) => {
                const i = index++;
                return `<li class="palette-item ${item.done ? 'done' : ''}" role="option" id="pi-${i}" data-index="${i}" aria-selected="${i === selected}">
                    <span class="pi-icon">${esc(item.icon)}</span>
                    <span class="pi-title">${highlight(item.title, query)}</span>
                    ${item.meta ? `<span class="pi-meta">${esc(item.meta)}</span>` : ''}
                </li>`;
            }).join('')}`).join('');
        input.setAttribute('aria-activedescendant', 'pi-' + selected);
    }

    function select(index) {
        if (!items.length) return;
        selected = (index + items.length) % items.length;
        list.querySelectorAll('.palette-item').forEach((node) => {
            node.setAttribute('aria-selected', String(Number(node.dataset.index) === selected));
        });
        input.setAttribute('aria-activedescendant', 'pi-' + selected);
        $('pi-' + selected)?.scrollIntoView({ block: 'nearest' });
    }

    function choose(index) {
        const item = items[index];
        if (!item) return;
        dialog.close();
        if (item.run) item.run();
        else if (item.href) window.location.href = item.href;
    }

    function matchingActions(query) {
        const q = query.toLowerCase();
        return ACTIONS.filter((a) => !q || a.title.toLowerCase().includes(q) || a.words.includes(q));
    }

    async function search() {
        const query = input.value.trim();
        const mine = ++requestNo;
        selected = 0;
        if (!query) {
            render([{ label: 'Quick actions', items: matchingActions('') }], '');
            return;
        }

        let data = { notes: [], todos: [], events: [] };
        try {
            data = (await api.get('/search' + qs({ q: query, limit: 6 }))).data;
        } catch (error) {
            if (mine === requestNo) list.innerHTML = `<li class="palette-empty">${esc(error.message)}</li>`;
            return;
        }
        if (mine !== requestNo) return;

        render([
            { label: 'Pages', items: data.notes.map((n) => ({ icon: n.icon || '📄', title: n.title || 'Untitled', meta: 'edited ' + fmtDay(n.updated_at), href: '/notes#' + n.id })) },
            { label: 'To-dos', items: data.todos.map((t) => ({ icon: t.is_done ? '☑️' : '⬜', title: t.title, done: t.is_done, meta: t.due_at ? 'due ' + fmtDateTime(t.due_at) : '', href: '/todos?open=' + t.id })) },
            { label: 'Events', items: data.events.map((e) => ({ icon: '📅', title: e.title, meta: fmtDateTime(e.starts_at) + (e.recurrence !== 'none' ? ' ↻' : ''), href: '/calendar?event=' + e.id + '#' + dayKey(new Date(e.starts_at)) })) },
            { label: 'Actions', items: matchingActions(query) },
        ], query);
    }

    const searchSoon = debounce(search, 140);

    function open() {
        if (dialog.open) { input.select(); return; }
        input.value = '';
        dialog.showModal();
        input.focus();
        search();
    }

    input.addEventListener('input', searchSoon);
    input.addEventListener('keydown', (event) => {
        if (event.key === 'ArrowDown') { event.preventDefault(); select(selected + 1); }
        else if (event.key === 'ArrowUp') { event.preventDefault(); select(selected - 1); }
        else if (event.key === 'Enter') { event.preventDefault(); choose(selected); }
    });
    list.addEventListener('mousemove', (event) => {
        const item = event.target.closest('.palette-item');
        if (item && Number(item.dataset.index) !== selected) select(Number(item.dataset.index));
    });
    list.addEventListener('click', (event) => {
        const item = event.target.closest('.palette-item');
        if (item) choose(Number(item.dataset.index));
    });
    dialog.addEventListener('click', (event) => { if (event.target === dialog) dialog.close(); });
    $('palette-open').addEventListener('click', open);
    shortcut('/', 'Search (same as ⌘K)', open, 'Anywhere');

    document.addEventListener('keydown', (event) => {
        if (event.defaultPrevented) return; // e.g. the editor used ⌘K to make a link
        if ((event.metaKey || event.ctrlKey) && !event.altKey && event.key.toLowerCase() === 'k') {
            event.preventDefault();
            open();
        }
    });
})();
