(function () {
    'use strict';

    const { api, qs, esc, fmtDateTime, fmtDay } = NoteIt;
    const $ = (id) => document.getElementById(id);

    const DAY_MS = 24 * 60 * 60 * 1000;

    function renderAgenda(calendar) {
        const items = [
            ...calendar.events.map((e) => ({ when: e.start, html: `<strong>${esc(e.title)}</strong><small>${esc(fmtDateTime(e.start))}${e.is_recurring ? ' · repeats' : ''}</small>` })),
            ...calendar.todos.map((t) => ({ when: t.due_at, html: `<strong>☐ ${esc(t.title)}</strong><small>due ${esc(fmtDateTime(t.due_at))}</small>` })),
        ].sort((a, b) => new Date(a.when) - new Date(b.when));

        $('agenda').innerHTML = items.length
            ? items.map((i) => `<li>${i.html}</li>`).join('')
            : '<li class="empty">Nothing scheduled.</li>';
    }

    async function load() {
        const from = new Date();
        const to = new Date(from.getTime() + 7 * DAY_MS);

        try {
            const [calendar, todos, notes] = await Promise.all([
                api.get('/calendar' + qs({ from: from.toISOString(), to: to.toISOString() })),
                api.get('/todos' + qs({ status: 'open', per_page: 5 })),
                api.get('/notes' + qs({ per_page: 5 })),
            ]);

            $('stat-notes').textContent = notes.meta.total;
            $('stat-todos').textContent = todos.meta.total;
            $('stat-events').textContent = calendar.data.events.length;
            $('stat-conflicts').textContent = calendar.data.conflicts.length;

            renderAgenda(calendar.data);

            $('dash-todos').innerHTML = todos.data.length
                ? todos.data.map((t) => `<li><strong>${esc(t.title)}</strong><small>${t.due_at ? 'due ' + esc(fmtDay(t.due_at)) : 'no due date'} · ${esc(t.priority)}</small></li>`).join('')
                : '<li class="empty">All done!</li>';

            $('dash-notes').innerHTML = notes.data.length
                ? notes.data.map((n) => `<li><strong><a class="plain-link" href="/notes#${n.id}">${esc(n.icon || '📄')} ${n.is_pinned ? '📌 ' : ''}${esc(n.title)}</a></strong><small>${esc((n.tags || []).map((t) => '#' + t).join(' '))}</small></li>`).join('')
                : '<li class="empty">No notes yet.</li>';
        } catch (error) {
            $('agenda').innerHTML = `<li class="error">${esc(error.message)}</li>`;
        }
    }

    load();
})();
