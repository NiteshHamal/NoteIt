/**
 * To-dos as a small Notion-style database:
 *   - List view: a table you edit in place (title, due date, priority, done)
 *   - Board view: cards grouped by priority; drag a card to another column to change its priority
 *   - Side peek: open a to-do to edit everything, including its notes (description)
 * All to-dos are loaded once; filtering and search happen in the browser.
 */
(function () {
    'use strict';

    const { api, qs, esc, toast, undoable, shortcut, debounce, dayLabel, fmtTime, fmtDateTime, toLocalInput, fromLocalInput, priorityPill } = NoteIt;
    const $ = (id) => document.getElementById(id);

    const PRIORITIES = ['high', 'medium', 'low'];
    const VIEW_KEY = 'noteit.todoView';

    let todos = [];
    let status = ['all', 'open', 'overdue', 'done'].includes(location.hash.slice(1)) ? location.hash.slice(1) : 'all';
    let view = localStorage.getItem(VIEW_KEY) === 'board' ? 'board' : 'list';
    let search = '';
    let peekId = null;

    // ---------------------------------------------------------------------------------------------
    // data helpers
    // ---------------------------------------------------------------------------------------------

    /** Same order as the API: open first, then by due date (no date last), newest first. */
    function sortTodos() {
        todos.sort((a, b) =>
            (a.is_done - b.is_done)
            || ((a.due_at === null) - (b.due_at === null))
            || (a.due_at && b.due_at ? new Date(a.due_at) - new Date(b.due_at) : 0)
            || (b.id - a.id));
    }

    const matchesStatus = (t, s) => s === 'all' || (s === 'open' && !t.is_done) || (s === 'done' && t.is_done) || (s === 'overdue' && t.is_overdue);

    function visible() {
        const q = search.toLowerCase();
        return todos.filter((t) => matchesStatus(t, status) && (!q || t.title.toLowerCase().includes(q) || (t.description || '').toLowerCase().includes(q)));
    }

    function replace(todo) {
        const i = todos.findIndex((t) => t.id === todo.id);
        if (i === -1) todos.push(todo);
        else todos[i] = todo;
        sortTodos();
    }

    async function update(id, payload) {
        try {
            const response = await api.patch('/todos/' + id, payload);
            replace(response.data);
            render();
            if (peekId === id) fillPeek(response.data, true);
            return response.data;
        } catch (error) {
            toast(error.message);
            render();
            return null;
        }
    }

    async function create(payload) {
        const response = await api.post('/todos', payload);
        replace(response.data);
        render();
        return response.data;
    }

    function remove(id) {
        const index = todos.findIndex((t) => t.id === id);
        if (index < 0) return;
        const [todo] = todos.splice(index, 1);
        render();
        undoable(`Deleted "${todo.title}"`, {
            commit: (keepalive) => api.del('/todos/' + id, { keepalive }),
            undo: () => {
                todos.splice(Math.min(index, todos.length), 0, todo);
                render();
            },
        });
    }

    function showError(message) {
        $('todo-error').textContent = message;
        $('todo-error').hidden = !message;
    }

    // ---------------------------------------------------------------------------------------------
    // rendering
    // ---------------------------------------------------------------------------------------------

    function dueText(todo) {
        if (!todo.due_at) return '';
        const d = new Date(todo.due_at);
        return dayLabel(d) + ' ' + fmtTime(todo.due_at);
    }

    function renderCounts() {
        const counts = { all: todos.length };
        ['open', 'overdue', 'done'].forEach((s) => { counts[s] = todos.filter((t) => matchesStatus(t, s)).length; });
        document.querySelectorAll('[data-count]').forEach((n) => { n.textContent = counts[n.dataset.count]; });

        const parts = [counts.open + ' open'];
        if (counts.overdue) parts.push(counts.overdue + ' overdue');
        parts.push(counts.done + ' done');
        $('todo-summary').textContent = parts.join(' · ');

        document.querySelectorAll('#todo-filter .db-tab').forEach((t) => {
            t.classList.toggle('active', t.dataset.status === status);
            t.setAttribute('aria-pressed', String(t.dataset.status === status));
        });
        document.querySelectorAll('#todo-view .seg-btn').forEach((b) => {
            b.classList.toggle('active', b.dataset.view === view);
            b.setAttribute('aria-pressed', String(b.dataset.view === view));
        });
    }

    function renderList() {
        const rows = visible();
        $('todo-rows').innerHTML = rows.length
            ? rows.map((t) => `
                <div class="db-row ${t.is_done ? 'done' : ''}" data-id="${t.id}" role="listitem">
                    <span class="db-cell c-check"><input type="checkbox" class="row-done" ${t.is_done ? 'checked' : ''} aria-label="Done: ${esc(t.title)}"></span>
                    <span class="db-cell c-name">
                        <input class="cell-input name-input" type="text" maxlength="150" value="${esc(t.title)}" aria-label="Title">
                        ${t.description ? '<span class="has-notes" title="Has notes">≡</span>' : ''}
                    </span>
                    <span class="db-cell c-due">
                        <input class="cell-input due-input ${t.is_overdue ? 'overdue' : ''} ${t.due_at ? '' : 'empty'}" type="datetime-local" value="${t.due_at ? esc(toLocalInput(t.due_at)) : ''}" aria-label="Due date" title="${esc(dueText(t))}">
                    </span>
                    <span class="db-cell c-pri">
                        <select class="cell-input pri-select p-${esc(t.priority)}" aria-label="Priority">
                            ${PRIORITIES.slice().reverse().map((p) => `<option value="${p}" ${p === t.priority ? 'selected' : ''}>${p[0].toUpperCase() + p.slice(1)}</option>`).join('')}
                        </select>
                    </span>
                    <span class="db-cell c-act">
                        <button type="button" class="icon-btn" data-open title="Open" aria-label="Open ${esc(t.title)}">↗</button>
                        <button type="button" class="icon-btn" data-delete title="Delete" aria-label="Delete ${esc(t.title)}">🗑</button>
                    </span>
                </div>`).join('')
            : `<div class="db-empty" role="listitem">${search ? 'No to-dos match your search.' : status === 'done' ? 'Nothing finished yet.' : status === 'overdue' ? 'Nothing overdue 🎉' : 'No to-dos. Add one below.'}</div>`;
    }

    function renderBoard() {
        const rows = visible();
        $('todo-board').innerHTML = PRIORITIES.map((p) => {
            const cards = rows.filter((t) => t.priority === p);
            return `
                <section class="board-col" data-priority="${p}">
                    <header class="board-head">${priorityPill(p)}<span class="count">${cards.length}</span></header>
                    <div class="board-cards">
                        ${cards.map((t) => `
                            <article class="board-card ${t.is_done ? 'done' : ''}" draggable="true" data-id="${t.id}" tabindex="0">
                                <div class="board-card-title">
                                    <input type="checkbox" class="row-done" ${t.is_done ? 'checked' : ''} aria-label="Done">
                                    <span>${esc(t.title)}</span>
                                </div>
                                ${t.due_at ? `<div class="due ${t.is_overdue ? 'overdue' : ''}">📅 ${esc(dueText(t))}</div>` : ''}
                                ${t.description ? `<div class="board-card-notes">${esc(t.description.slice(0, 90))}</div>` : ''}
                            </article>`).join('')}
                    </div>
                    <button type="button" class="board-add" data-add="${p}">＋ New</button>
                </section>`;
        }).join('');
    }

    function render() {
        renderCounts();
        $('todo-table').hidden = view !== 'list';
        $('todo-board').hidden = view !== 'board';
        if (view === 'list') renderList();
        else renderBoard();
    }

    // ---------------------------------------------------------------------------------------------
    // list view events
    // ---------------------------------------------------------------------------------------------

    const idOf = (node) => Number(node.closest('[data-id]').dataset.id);
    const find = (id) => todos.find((t) => t.id === id);

    $('todo-rows').addEventListener('change', (event) => {
        const row = event.target.closest('[data-id]');
        if (!row) return;
        const id = idOf(row);
        const target = event.target;

        if (target.classList.contains('row-done')) update(id, { is_done: target.checked });
        else if (target.classList.contains('due-input')) update(id, { due_at: fromLocalInput(target.value) });
        else if (target.classList.contains('pri-select')) update(id, { priority: target.value });
        else if (target.classList.contains('name-input')) {
            const title = target.value.trim();
            if (!title) {
                target.value = find(id).title;
                return;
            }
            if (title !== find(id).title) update(id, { title });
        }
    });

    $('todo-rows').addEventListener('keydown', (event) => {
        if (event.key === 'Enter' && event.target.classList.contains('name-input')) event.target.blur();
        if (event.key === 'Escape' && event.target.classList.contains('name-input')) {
            event.target.value = find(idOf(event.target)).title;
            event.target.blur();
        }
    });

    $('todo-rows').addEventListener('click', (event) => {
        if (event.target.closest('[data-open]')) openPeek(idOf(event.target));
        if (event.target.closest('[data-delete]')) remove(idOf(event.target));
    });

    $('todo-due').addEventListener('input', () => $('todo-due').classList.toggle('empty', !$('todo-due').value));

    $('todo-form').addEventListener('submit', async (event) => {
        event.preventDefault();
        showError('');
        const title = $('todo-title').value.trim();
        if (!title) {
            $('todo-title').focus();
            return;
        }
        try {
            await create({
                title,
                due_at: fromLocalInput($('todo-due').value),
                priority: $('todo-priority').value,
            });
            $('todo-title').value = '';
            $('todo-due').value = '';
            $('todo-due').classList.add('empty');
            $('todo-priority').value = 'medium';
            $('todo-title').focus();
            toast('To-do added');
        } catch (error) {
            showError(error.message);
        }
    });

    // ---------------------------------------------------------------------------------------------
    // board view events
    // ---------------------------------------------------------------------------------------------

    let dragId = null;

    $('todo-board').addEventListener('change', (event) => {
        if (event.target.classList.contains('row-done')) update(idOf(event.target), { is_done: event.target.checked });
    });

    $('todo-board').addEventListener('click', (event) => {
        const add = event.target.closest('[data-add]');
        if (add) {
            startBoardAdd(add.dataset.add);
            return;
        }
        if (event.target.closest('.row-done, .board-new')) return;
        const card = event.target.closest('.board-card');
        if (card) openPeek(Number(card.dataset.id));
    });

    $('todo-board').addEventListener('keydown', (event) => {
        const card = event.target.closest('.board-card');
        if (card && event.key === 'Enter' && event.target === card) openPeek(Number(card.dataset.id));
    });

    function startBoardAdd(priority) {
        const col = $('todo-board').querySelector(`[data-priority="${priority}"] .board-cards`);
        let form = col.querySelector('.board-new');
        if (!form) {
            col.insertAdjacentHTML('beforeend', `<form class="board-card board-new" autocomplete="off"><input type="text" maxlength="150" placeholder="Type a name, press Enter" aria-label="New to-do"></form>`);
            form = col.querySelector('.board-new');
            const input = form.querySelector('input');
            form.addEventListener('submit', async (event) => {
                event.preventDefault();
                const title = input.value.trim();
                if (!title) return;
                try {
                    await create({ title, priority });
                    startBoardAdd(priority); // keep adding
                } catch (error) {
                    toast(error.message);
                }
            });
            input.addEventListener('keydown', (event) => { if (event.key === 'Escape') form.remove(); });
            input.addEventListener('blur', () => setTimeout(() => { if (!input.value.trim()) form.remove(); }, 150));
        }
        form.querySelector('input').focus();
    }

    $('todo-board').addEventListener('dragstart', (event) => {
        const card = event.target.closest('.board-card');
        if (!card || card.classList.contains('board-new')) return;
        dragId = Number(card.dataset.id);
        card.classList.add('dragging');
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/plain', String(dragId));
    });

    $('todo-board').addEventListener('dragover', (event) => {
        const col = event.target.closest('.board-col');
        if (!col || dragId === null) return;
        event.preventDefault();
        document.querySelectorAll('.board-col.drop').forEach((c) => c !== col && c.classList.remove('drop'));
        col.classList.add('drop');
    });

    $('todo-board').addEventListener('drop', (event) => {
        const col = event.target.closest('.board-col');
        if (!col || dragId === null) return;
        event.preventDefault();
        const todo = find(dragId);
        if (todo && todo.priority !== col.dataset.priority) {
            todo.priority = col.dataset.priority; // move the card straight away, then save
            render();
            update(todo.id, { priority: col.dataset.priority });
        }
    });

    $('todo-board').addEventListener('dragend', () => {
        dragId = null;
        document.querySelectorAll('.board-col.drop, .board-card.dragging').forEach((n) => n.classList.remove('drop', 'dragging'));
    });

    // ---------------------------------------------------------------------------------------------
    // side peek
    // ---------------------------------------------------------------------------------------------

    const peek = $('peek');

    function fillPeek(todo, keepText) {
        $('peek-done').checked = todo.is_done;
        if (!keepText || document.activeElement !== $('peek-title')) $('peek-title').value = todo.title;
        if (!keepText || document.activeElement !== $('peek-description')) $('peek-description').value = todo.description || '';
        $('peek-due').value = todo.due_at ? toLocalInput(todo.due_at) : '';
        $('peek-priority').value = todo.priority;
        $('peek-priority').className = 'p-' + todo.priority;
        $('peek-status').innerHTML = todo.is_done
            ? `<span class="pill p-low">Done</span> <span class="muted small">${todo.completed_at ? esc(fmtDateTime(todo.completed_at)) : ''}</span>`
            : todo.is_overdue ? '<span class="pill p-high">Overdue</span>' : '<span class="pill">Open</span>';
        $('peek-created').textContent = fmtDateTime(todo.created_at);
        peek.classList.toggle('done', todo.is_done);
    }

    function openPeek(id) {
        const todo = find(id);
        if (!todo) return;
        peekId = id;
        $('peek-saved').textContent = '';
        fillPeek(todo, false);
        if (!peek.open) peek.showModal();
        $('peek-title').blur();
    }

    async function peekSave(payload) {
        if (!peekId) return;
        $('peek-saved').textContent = 'Saving…';
        const saved = await update(peekId, payload);
        $('peek-saved').textContent = saved ? 'Saved' : 'Not saved';
    }

    $('peek-done').addEventListener('change', (e) => peekSave({ is_done: e.target.checked }));
    $('peek-due').addEventListener('change', (e) => peekSave({ due_at: fromLocalInput(e.target.value) }));
    $('peek-priority').addEventListener('change', (e) => peekSave({ priority: e.target.value }));
    $('peek-title').addEventListener('change', (e) => {
        const title = e.target.value.trim();
        if (title) peekSave({ title });
        else e.target.value = find(peekId).title;
    });
    $('peek-title').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } });
    const saveDescription = debounce(() => peekSave({ description: $('peek-description').value.trim() || null }), 700);
    $('peek-description').addEventListener('input', () => { $('peek-saved').textContent = 'Saving…'; saveDescription(); });

    $('peek-delete').addEventListener('click', () => {
        const id = peekId;
        peek.close();
        remove(id);
    });

    // click on the dimmed backdrop closes the peek
    peek.addEventListener('click', (event) => { if (event.target === peek) peek.close(); });
    peek.addEventListener('close', () => {
        if (document.activeElement === $('peek-description')) saveDescription();
        peekId = null;
    });

    // ---------------------------------------------------------------------------------------------
    // toolbar
    // ---------------------------------------------------------------------------------------------

    $('todo-filter').addEventListener('click', (event) => {
        const tab = event.target.closest('[data-status]');
        if (!tab) return;
        status = tab.dataset.status;
        history.replaceState(null, '', status === 'all' ? location.pathname : '#' + status);
        render();
    });

    $('todo-view').addEventListener('click', (event) => {
        const button = event.target.closest('[data-view]');
        if (!button) return;
        view = button.dataset.view;
        localStorage.setItem(VIEW_KEY, view);
        render();
    });

    $('todo-search').addEventListener('input', debounce(() => {
        search = $('todo-search').value.trim();
        render();
    }, 120));

    $('todo-new').addEventListener('click', () => {
        if (view === 'board') startBoardAdd('medium');
        else $('todo-title').focus();
    });

    shortcut('n', 'New to-do', () => $('todo-new').click(), 'To-dos');
    shortcut('f', 'Filter the list', () => $('todo-search').focus(), 'To-dos');
    shortcut('v', 'Switch list / board', () => document.querySelector(`#todo-view [data-view="${view === 'board' ? 'list' : 'board'}"]`).click(), 'To-dos');
    ['all', 'open', 'overdue', 'done'].forEach((name, i) => {
        shortcut(String(i + 1), `Show ${name === 'all' ? 'all' : name}`, () => document.querySelector(`#todo-filter [data-status="${name}"]`).click(), 'To-dos');
    });

    // ---------------------------------------------------------------------------------------------
    // start
    // ---------------------------------------------------------------------------------------------

    // links from quick search: /todos?new=1 focuses the add box, /todos?open=<id> opens that to-do
    const params = new URLSearchParams(location.search);
    if (params.has('new') || params.has('open')) history.replaceState(null, '', location.pathname + location.hash);

    api.get('/todos' + qs({ status: 'all', per_page: 500 }))
        .then((response) => {
            todos = response.data;
            sortTodos();
            render();
            $('todo-rows').removeAttribute('aria-busy');
            if (params.has('new')) $('todo-new').click();
            const openId = Number(params.get('open'));
            if (openId && find(openId)) openPeek(openId);
        })
        .catch((error) => {
            $('todo-rows').innerHTML = '';
            $('todo-rows').removeAttribute('aria-busy');
            showError(error.message);
        });
})();
