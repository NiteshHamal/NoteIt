/**
 * Dashboard ("Home"): greeting, summary tiles, recently edited pages, the next 7 days and open to-dos.
 * To-dos can be ticked off or added right here.
 */
(function () {
    'use strict';

    const { api, qs, esc, toast, dayKey, dayLabel, fmtTime, fmtDay, fmtRelative, fmtDateTime, colorFor, priorityPill, shortcut } = NoteIt;

    shortcut('n', 'New to-do', () => document.getElementById('quick-todo-title').focus(), 'Dashboard');
    const $ = (id) => document.getElementById(id);

    const DAY_MS = 24 * 60 * 60 * 1000;
    let openTodos = [];

    // ---- greeting ---------------------------------------------------------------------------

    function greet() {
        const hour = new Date().getHours();
        const part = hour < 5 ? 'Good night' : hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
        $('greeting').textContent = part + ', ' + $('greeting').dataset.name;
        $('today-line').textContent = new Date().toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    }

    // ---- recent pages -----------------------------------------------------------------------

    function renderRecent(notes) {
        const recent = [...notes].sort((a, b) => (b.updated_at || '').localeCompare(a.updated_at || '')).slice(0, 6);

        $('recent-pages').innerHTML = recent.length
            ? recent.map((n) => `
                <a class="page-card" href="/notes#${n.id}">
                    <span class="page-card-top c-${colorFor(n.id)}"></span>
                    <span class="page-card-icon">${esc(n.icon || '📄')}</span>
                    <span class="page-card-title">${esc(n.title || 'Untitled')}</span>
                    <span class="page-card-meta">${n.is_pinned ? '★ · ' : ''}${esc(fmtRelative(n.updated_at))}</span>
                </a>`).join('')
            : `<a class="page-card empty" href="/notes"><span class="page-card-icon">＋</span><span class="page-card-title">Create your first page</span></a>`;
    }

    // ---- agenda -----------------------------------------------------------------------------

    function renderAgenda(calendar) {
        const clashKeys = new Set(calendar.conflicts.flatMap((c) => [c.first, c.second].map((o) => o.event_id + '|' + o.start)));
        const items = [
            ...calendar.events.map((e) => ({ type: 'event', when: e.start, data: e })),
            ...calendar.todos.filter((t) => !t.is_done).map((t) => ({ type: 'todo', when: t.due_at, data: t })),
        ].sort((a, b) => new Date(a.when) - new Date(b.when));

        if (!items.length) {
            $('agenda').innerHTML = '<div class="empty-note">🌤️ Nothing scheduled for the next 7 days.</div>';
            return;
        }

        const groups = new Map();
        items.forEach((item) => {
            const key = dayKey(new Date(item.when));
            if (!groups.has(key)) groups.set(key, []);
            groups.get(key).push(item);
        });

        $('agenda').innerHTML = [...groups.entries()].map(([key, list]) => `
            <div class="agenda-day">
                <div class="agenda-date ${dayLabel(new Date(list[0].when)) === 'Today' ? 'today' : ''}">${esc(dayLabel(new Date(list[0].when)))}</div>
                <ul>
                    ${list.map(({ type, data }) => type === 'event'
                        ? `<li><a href="/calendar#${key}" class="agenda-item">
                                <span class="dot c-${colorFor(data.event_id)}"></span>
                                <span class="agenda-time">${esc(fmtTime(data.start))}</span>
                                <span class="agenda-title">${esc(data.title)}${data.is_recurring ? ' <span class="muted">↻</span>' : ''}</span>
                                ${clashKeys.has(data.event_id + '|' + data.start) ? '<span class="pill p-high" title="Overlaps another event">Clash</span>' : ''}
                           </a></li>`
                        : `<li><a href="/todos" class="agenda-item">
                                <span class="dot todo"></span>
                                <span class="agenda-time">${esc(fmtTime(data.due_at))}</span>
                                <span class="agenda-title">☐ ${esc(data.title)}</span>
                                ${priorityPill(data.priority)}
                           </a></li>`).join('')}
                </ul>
            </div>`).join('');
    }

    function renderClashes(conflicts) {
        const node = $('clash-callout');
        node.hidden = !conflicts.length;
        if (!conflicts.length) return;
        const first = conflicts[0];
        node.innerHTML = `<span class="callout-icon">⚠️</span><div><strong>${conflicts.length} clash${conflicts.length === 1 ? '' : 'es'} this week.</strong>
            ${esc(first.first.title)} overlaps ${esc(first.second.title)} on ${esc(fmtDay(first.first.start))}.
            <a href="/calendar#${dayKey(new Date(first.first.start))}">Review in calendar →</a></div>`;
    }

    // ---- to-dos -----------------------------------------------------------------------------

    function renderTodos() {
        const shown = openTodos.slice(0, 7);
        $('dash-todos').innerHTML = shown.length
            ? shown.map((t) => `
                <li class="check-item" data-id="${t.id}">
                    <input type="checkbox" aria-label="Mark ${esc(t.title)} as done">
                    <span class="check-title">${esc(t.title)}</span>
                    ${t.due_at ? `<span class="due ${t.is_overdue ? 'overdue' : ''}">${esc(dayLabel(new Date(t.due_at)))}</span>` : ''}
                    ${priorityPill(t.priority)}
                </li>`).join('')
            : '<li class="empty-note">🎉 All done. Nice work!</li>';

        if (openTodos.length > shown.length) {
            $('dash-todos').insertAdjacentHTML('beforeend', `<li class="more-link"><a href="/todos">+ ${openTodos.length - shown.length} more</a></li>`);
        }
    }

    $('dash-todos').addEventListener('change', async (event) => {
        const item = event.target.closest('[data-id]');
        if (!item) return;
        const id = Number(item.dataset.id);
        item.classList.add('completing');
        try {
            await api.patch('/todos/' + id, { is_done: true });
            setTimeout(() => {
                openTodos = openTodos.filter((t) => t.id !== id);
                $('stat-todos').textContent = openTodos.length;
                renderTodos();
            }, 450);
            toast('Done ✓');
        } catch (error) {
            item.classList.remove('completing');
            event.target.checked = false;
            toast(error.message);
        }
    });

    $('quick-todo').addEventListener('submit', async (event) => {
        event.preventDefault();
        const input = $('quick-todo-title');
        const title = input.value.trim();
        if (!title) return;
        try {
            const response = await api.post('/todos', { title });
            input.value = '';
            openTodos.unshift(response.data);
            $('stat-todos').textContent = openTodos.length;
            renderTodos();
        } catch (error) {
            toast(error.message);
        }
    });

    // ---- load -------------------------------------------------------------------------------

    async function load() {
        // from the start of this hour, so the request (and its offline copy) stays the same for a while
        const from = new Date();
        from.setMinutes(0, 0, 0);
        const to = new Date(from.getTime() + 7 * DAY_MS);

        try {
            const [calendar, todos, notes] = await Promise.all([
                api.get('/calendar' + qs({ from: from.toISOString(), to: to.toISOString() })),
                api.get('/todos' + qs({ status: 'open', per_page: 500 })),
                api.get('/notes' + qs({ per_page: 500 })),
            ]);

            openTodos = todos.data;
            $('stat-notes').textContent = notes.meta.total;
            $('stat-todos').textContent = todos.meta.total;
            $('stat-overdue').textContent = openTodos.filter((t) => t.is_overdue).length;
            $('stat-events').textContent = calendar.data.events.length;

            renderRecent(notes.data);
            renderAgenda(calendar.data);
            renderClashes(calendar.data.conflicts);
            renderTodos();
        } catch (error) {
            $('agenda').innerHTML = `<p class="error">${esc(error.message)}</p>`;
            ['stat-notes', 'stat-todos', 'stat-overdue', 'stat-events'].forEach((id) => { $(id).textContent = '–'; });
            $('dash-todos').innerHTML = '';
            $('recent-pages').innerHTML = '';
        }
        ['agenda', 'dash-todos'].forEach((id) => $(id).removeAttribute('aria-busy'));
    }

    // ---- reminders (notifier microservice) ---------------------------------------------------

    async function loadReminders() {
        try {
            const feed = await api.get('/notifications' + qs({ limit: 10 }));
            if (!feed.meta.enabled) return;
            $('reminders-section').hidden = false;
            $('reminders').innerHTML = feed.data.length
                ? feed.data.map((n) => `
                    <li class="check-item">
                        <span aria-hidden="true">${n.kind === 'event' ? '📅' : '⏰'}</span>
                        <a class="check-title" href="${n.kind === 'event' ? '/calendar#' + dayKey(new Date(n.at)) : '/todos'}">${esc(n.title)}</a>
                        <span class="due">${esc(fmtDateTime(n.at))}</span>
                    </li>`).join('')
                : '<li class="empty-note">No reminders yet.</li>';
        } catch (error) {
            // The feed is optional: a failure here must not break the dashboard.
        }
    }

    greet();
    load();
    loadReminders();
})();
