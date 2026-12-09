/**
 * Calendar: month, week and list (agenda) views over the /calendar API (recurring events already expanded on the server).
 * Clashes (from ConflictService) are flagged on the events and listed in a banner.
 * Events are created and edited in a dialog. A URL hash like #2026-12-04 opens that date.
 */
(function () {
    'use strict';

    const { api, qs, esc, dayKey, dayLabel, toLocalInput, fromLocalInput, fmtTime, fmtDay, colorFor, toast, undoable, shortcut } = NoteIt;
    const $ = (id) => document.getElementById(id);

    const MAX_PER_DAY = 3;
    const HOUR_PX = 48;
    const VIEW_KEY = 'noteit.calView';
    const UNITS = { daily: 'day(s)', weekly: 'week(s)', monthly: 'month(s)' };

    const VIEWS = ['month', 'week', 'agenda'];
    // Phones get the list by default: a 7-column grid has no room for event names.
    const narrow = window.matchMedia('(max-width: 700px)');
    const saved = localStorage.getItem(VIEW_KEY);
    let view = VIEWS.includes(saved) ? saved : (narrow.matches ? 'agenda' : 'month');
    let focus = startOfDay(new Date());     // the date the view is built around
    let highlight = null;                   // a day key to highlight (from the URL hash)
    let loaded = { events: [], todos: [], conflicts: [] }; // last API answer
    let data = loaded;                                       // what is shown (minus events waiting to be deleted)
    const hiddenEvents = new Set();                          // deleted, waiting for the Undo window to pass
    let clashKeys = new Set();
    let editingId = null;
    let loading = true;     // until the first answer: the list view shows placeholders

    // ---------------------------------------------------------------------------------------------
    // dates
    // ---------------------------------------------------------------------------------------------

    function startOfDay(date) {
        return new Date(date.getFullYear(), date.getMonth(), date.getDate());
    }

    function addDays(date, days) {
        return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
    }

    /** Monday on or before the date. */
    function weekStart(date) {
        return addDays(startOfDay(date), -((date.getDay() + 6) % 7));
    }

    function range() {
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

    function parseKey(key) {
        const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key || '');
        return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
    }

    const occKey = (o) => o.event_id + '|' + o.start;

    // ---------------------------------------------------------------------------------------------
    // loading
    // ---------------------------------------------------------------------------------------------

    async function load() {
        const { from, to } = range();
        if (loading) render(); // empty grid straight away instead of a blank page
        else renderTitle();
        try {
            const response = await api.get('/calendar' + qs({ from: from.toISOString(), to: to.toISOString() }));
            loaded = response.data;
            showError('');
        } catch (error) {
            showError(error.message);
        }
        loading = false;
        render();
    }

    function showError(message) {
        $('cal-error').textContent = message;
        $('cal-error').hidden = !message;
    }

    // ---------------------------------------------------------------------------------------------
    // rendering
    // ---------------------------------------------------------------------------------------------

    function renderTitle() {
        if (view !== 'week') {
            $('cal-title').innerHTML = `<strong>${esc(focus.toLocaleDateString([], { month: 'long' }))}</strong> ${focus.getFullYear()}`;
        } else {
            const from = weekStart(focus);
            const to = addDays(from, 6);
            const sameMonth = from.getMonth() === to.getMonth();
            $('cal-title').innerHTML = `<strong>${esc(from.toLocaleDateString([], { month: sameMonth ? 'long' : 'short' }))}${sameMonth ? '' : ' – ' + esc(to.toLocaleDateString([], { month: 'short' }))}</strong> ${to.getFullYear()}`;
        }
        document.querySelectorAll('#cal-view .seg-btn').forEach((b) => {
            b.classList.toggle('active', b.dataset.view === view);
            b.setAttribute('aria-pressed', String(b.dataset.view === view));
        });
    }

    function groupByDay() {
        const days = {};
        const bucket = (key) => (days[key] = days[key] || { events: [], todos: [] });
        data.events.forEach((o) => bucket(dayKey(new Date(o.start))).events.push(o));
        data.todos.forEach((t) => bucket(dayKey(new Date(t.due_at))).todos.push(t));
        return days;
    }

    function eventChip(o) {
        const clash = clashKeys.has(occKey(o));
        return `<button type="button" class="ev c-${colorFor(o.event_id)} ${clash ? 'clash' : ''}" data-event-id="${o.event_id}" data-start="${esc(o.start)}" data-end="${esc(o.end)}" title="${esc(o.title)} · ${esc(fmtTime(o.start))}–${esc(fmtTime(o.end))}${clash ? ' · overlaps another event' : ''}">
            <span class="ev-time">${esc(fmtTime(o.start))}</span> <span class="ev-name">${esc(o.title)}</span>${o.is_recurring ? '<span class="ev-rec">↻</span>' : ''}${clash ? '<span class="ev-warn">⚠</span>' : ''}
        </button>`;
    }

    function todoChip(t) {
        return `<a href="/todos" class="ev-todo ${t.is_done ? 'done' : ''}" title="To-do due ${esc(fmtTime(t.due_at))}">${t.is_done ? '☑' : '☐'} ${esc(t.title)}</a>`;
    }

    function renderMonth() {
        const days = groupByDay();
        const { from } = range();
        const todayKey = dayKey(new Date());
        let html = '';

        for (let i = 0; i < 42; i++) {
            const date = addDays(from, i);
            const key = dayKey(date);
            const entry = days[key] || { events: [], todos: [] };
            const classes = ['cal-day'];
            if (date.getMonth() !== focus.getMonth()) classes.push('other');
            if (key === todayKey) classes.push('today');
            if (key === highlight) classes.push('focus');
            if (date.getDay() === 0 || date.getDay() === 6) classes.push('weekend');

            const chips = [...entry.events.map(eventChip), ...entry.todos.map(todoChip)];
            const shown = chips.slice(0, MAX_PER_DAY).join('');
            const more = chips.length > MAX_PER_DAY ? `<button type="button" class="ev-more" data-more="${key}">${chips.length - MAX_PER_DAY} more</button>` : '';
            const label = date.getDate() === 1 ? date.toLocaleDateString([], { month: 'short', day: 'numeric' }) : date.getDate();

            html += `<div class="${classes.join(' ')}" data-day="${key}">
                <div class="day-top"><span class="num">${esc(String(label))}</span><button type="button" class="day-add" data-add="${key}" aria-label="Add event on ${esc(key)}">＋</button></div>
                ${shown}${more}
            </div>`;
        }

        $('cal-grid').innerHTML = html;
    }

    /** Side-by-side columns for overlapping events within one day. */
    function layoutDay(items) {
        items.sort((a, b) => a.top - b.top || b.height - a.height);
        let cluster = [];
        let clusterEnd = -1;
        const finish = () => {
            const cols = Math.max(...cluster.map((i) => i.col)) + 1;
            cluster.forEach((i) => { i.cols = cols; });
            cluster = [];
        };
        items.forEach((item) => {
            if (cluster.length && item.top >= clusterEnd) finish();
            const used = new Set(cluster.filter((c) => c.top + c.height > item.top).map((c) => c.col));
            let col = 0;
            while (used.has(col)) col++;
            item.col = col;
            cluster.push(item);
            clusterEnd = Math.max(clusterEnd, item.top + item.height);
        });
        if (cluster.length) finish();
        return items;
    }

    function renderWeek() {
        const from = weekStart(focus);
        const todayKey = dayKey(new Date());
        const days = [...Array(7)].map((_, i) => addDays(from, i));
        const byDay = groupByDay();

        $('week-head').innerHTML = '<span class="gutter"></span>' + days.map((d) => {
            const key = dayKey(d);
            return `<button type="button" class="week-day ${key === todayKey ? 'today' : ''} ${key === highlight ? 'focus' : ''}" data-goto="${key}">
                <span class="wd">${esc(d.toLocaleDateString([], { weekday: 'short' }))}</span><span class="num">${d.getDate()}</span></button>`;
        }).join('');

        $('week-allday').innerHTML = '<span class="gutter muted small">to-dos</span>' + days.map((d) => {
            const todos = (byDay[dayKey(d)] || { todos: [] }).todos;
            return `<div class="allday-cell">${todos.map(todoChip).join('')}</div>`;
        }).join('');

        // hour labels + one column per day
        let html = '<div class="hours">' + [...Array(24)].map((_, h) => `<div class="hour" style="height:${HOUR_PX}px"><span>${h === 0 ? '' : new Date(2000, 0, 1, h).toLocaleTimeString([], { hour: 'numeric' })}</span></div>`).join('') + '</div>';

        days.forEach((d) => {
            const dayStart = d.getTime();
            const dayEnd = addDays(d, 1).getTime();
            const items = data.events
                .filter((o) => new Date(o.start).getTime() < dayEnd && new Date(o.end).getTime() > dayStart)
                .map((o) => {
                    const s = Math.max(new Date(o.start).getTime(), dayStart);
                    const e = Math.min(new Date(o.end).getTime(), dayEnd);
                    const top = ((s - dayStart) / 3600000) * HOUR_PX;
                    return { o, top, height: Math.max(((e - s) / 3600000) * HOUR_PX, 20) };
                });

            const blocks = layoutDay(items).map(({ o, top, height, col, cols }) => {
                const clash = clashKeys.has(occKey(o));
                const short = height < 40;
                return `<button type="button" class="week-ev c-${colorFor(o.event_id)} ${clash ? 'clash' : ''} ${short ? 'short' : ''}" data-event-id="${o.event_id}" data-start="${esc(o.start)}" data-end="${esc(o.end)}"
                    style="top:${top}px;height:${height - 2}px;left:calc(${(100 / cols) * col}% + 2px);width:calc(${100 / cols}% - 4px)"
                    title="${esc(o.title)} · ${esc(fmtTime(o.start))}–${esc(fmtTime(o.end))}${clash ? ' · overlaps another event' : ''}">
                    <strong>${clash ? '⚠ ' : ''}${esc(o.title)}${o.is_recurring ? ' ↻' : ''}</strong>
                    <span>${esc(fmtTime(o.start))}${short ? '' : ' – ' + esc(fmtTime(o.end))}</span>
                    <span class="resize" aria-hidden="true"></span>
                </button>`;
            }).join('');

            const key = dayKey(d);
            let now = '';
            if (key === todayKey) {
                const t = new Date();
                now = `<div class="now-line" style="top:${(t.getHours() + t.getMinutes() / 60) * HOUR_PX}px"></div>`;
            }
            html += `<div class="week-col ${key === todayKey ? 'today' : ''}" data-col="${key}" style="height:${24 * HOUR_PX}px">${blocks}${now}</div>`;
        });

        $('week-body').innerHTML = html;
    }

    /** List view: one section per day that has something on it, for the focused month. */
    function renderAgenda() {
        if (loading) {
            $('cal-agenda').innerHTML = [...Array(4)].map(() => `<section class="agenda-group" aria-hidden="true">
                <header class="agenda-head"><span class="sk" style="--w:180px"></span></header>
                <div class="sk-row"><span class="sk" style="--w:70px"></span><span class="sk round"></span><span class="sk" style="--w:45%"></span></div>
            </section>`).join('');
            return;
        }
        const days = groupByDay();
        const todayKey = dayKey(new Date());
        const keys = Object.keys(days).sort();
        if (!keys.length) {
            $('cal-agenda').innerHTML = `<div class="empty-note">🌤️ Nothing scheduled in ${esc(focus.toLocaleDateString([], { month: 'long' }))}.
                <button type="button" class="link-btn" data-add="${dayKey(focus)}">Add an event</button></div>`;
            return;
        }
        $('cal-agenda').innerHTML = keys.map((key) => {
            const date = parseKey(key);
            const { events, todos } = days[key];
            const rows = [
                ...events.map((o) => {
                    const clash = clashKeys.has(occKey(o));
                    return `<li><button type="button" class="agenda-row c-${colorFor(o.event_id)} ${clash ? 'clash' : ''}" data-event-id="${o.event_id}">
                        <span class="agenda-time">${esc(fmtTime(o.start))}<small>${esc(fmtTime(o.end))}</small></span>
                        <span class="dot"></span>
                        <span class="agenda-title">${esc(o.title)}${o.is_recurring ? ' <span class="muted">↻</span>' : ''}</span>
                        ${clash ? '<span class="ev-warn" title="Overlaps another event">⚠</span>' : ''}
                    </button></li>`;
                }),
                ...todos.map((t) => `<li><a href="/todos" class="agenda-row ${t.is_done ? 'done' : ''}">
                        <span class="agenda-time">${esc(fmtTime(t.due_at))}</span>
                        <span class="dot todo"></span>
                        <span class="agenda-title">${t.is_done ? '☑' : '☐'} ${esc(t.title)}</span>
                    </a></li>`),
            ].join('');
            const full = date.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' });
            const relative = dayLabel(date);
            const label = /\d/.test(relative) ? full : relative;
            return `<section class="agenda-group ${key === todayKey ? 'today' : ''} ${key === highlight ? 'focus' : ''}" id="day-${key}">
                <header class="agenda-head"><span>${esc(label)}${label === full ? '' : ` <span class="muted">· ${esc(full)}</span>`}</span>
                    <button type="button" class="day-add" data-add="${key}" aria-label="Add event on ${esc(full)}">＋</button></header>
                <ul>${rows}</ul>
            </section>`;
        }).join('');
    }

    function renderClashes() {
        const banner = $('clash-banner');
        const list = data.conflicts;
        banner.hidden = !list.length;
        if (!list.length) return;

        const shown = list.slice(0, 3).map((c) => `
            <li><button type="button" class="link-btn" data-event-id="${c.first.event_id}">${esc(c.first.title)}</button>
            overlaps <button type="button" class="link-btn" data-event-id="${c.second.event_id}">${esc(c.second.title)}</button>
            <span class="muted">· ${esc(fmtDay(c.first.start))}, ${esc(fmtTime(c.first.start))}–${esc(fmtTime(c.first.end))} / ${esc(fmtTime(c.second.start))}–${esc(fmtTime(c.second.end))}</span></li>`).join('');

        banner.innerHTML = `<span class="callout-icon">⚠️</span><div><strong>${list.length} clash${list.length === 1 ? '' : 'es'} in this ${view === 'week' ? 'week' : 'month'}</strong>
            <ul class="clash-list">${shown}</ul>${list.length > 3 ? `<span class="muted small">and ${list.length - 3} more</span>` : ''}</div>`;
    }

    let scrolledWeek = false;
    function render() {
        const visible = (id) => !hiddenEvents.has(id);
        data = {
            ...loaded,
            events: loaded.events.filter((o) => visible(o.event_id)),
            conflicts: loaded.conflicts.filter((c) => visible(c.first.event_id) && visible(c.second.event_id)),
        };
        clashKeys = new Set(data.conflicts.flatMap((c) => [occKey(c.first), occKey(c.second)]));
        renderTitle();
        $('cal-month').hidden = view !== 'month';
        $('cal-week').hidden = view !== 'week';
        $('cal-agenda').hidden = view !== 'agenda';
        if (view === 'month') renderMonth();
        else if (view === 'agenda') {
            renderAgenda();
            // jump to the chosen day, or in the current month to today / the next day with something on
            const todayKey = dayKey(new Date());
            const groups = [...document.querySelectorAll('.agenda-group')];
            const target = (highlight && document.getElementById('day-' + highlight))
                || groups.find((g) => g.id.slice(4) >= todayKey && dayKey(focus).slice(0, 7) === todayKey.slice(0, 7));
            if (target && target !== groups[0]) target.scrollIntoView({ block: 'start' });
        } else {
            renderWeek();
            if (!scrolledWeek) {
                $('week-scroll').scrollTop = 7.5 * HOUR_PX; // start the day at 07:30
                scrolledWeek = true;
            }
        }
        renderClashes();
    }

    // ---------------------------------------------------------------------------------------------
    // event dialog
    // ---------------------------------------------------------------------------------------------

    const dialog = $('event-dialog');

    function formError(message) {
        $('event-error').textContent = message;
        $('event-error').hidden = !message;
    }

    function syncRecurrenceFields() {
        const rec = $('event-recurrence').value;
        $('recurrence-extra').hidden = rec === 'none';
        $('interval-unit').textContent = UNITS[rec] || '';
    }

    function fillForm(event) {
        editingId = event ? event.id : null;
        $('event-form-title').textContent = event ? 'Edit event' : 'New event';
        $('event-title').value = event ? event.title : '';
        $('event-start').value = event ? toLocalInput(event.starts_at) : '';
        $('event-end').value = event ? toLocalInput(event.ends_at) : '';
        $('event-recurrence').value = event ? event.recurrence : 'none';
        $('event-interval').value = event ? event.recurrence_interval : 1;
        $('event-until').value = event && event.recurrence_until ? event.recurrence_until.slice(0, 10) : '';
        $('event-description').value = event ? (event.description ?? '') : '';
        $('event-delete').hidden = !event;
        $('event-note').hidden = !(event && event.recurrence !== 'none');
        formError('');
        syncRecurrenceFields();
    }

    function openDialog() {
        if (!dialog.open) dialog.showModal();
        if (!editingId) $('event-title').focus();
    }

    function newEventAt(date, hour = 9, minute = 0) {
        fillForm(null);
        const start = new Date(date.getFullYear(), date.getMonth(), date.getDate(), hour, minute);
        const end = new Date(start.getTime() + 60 * 60 * 1000);
        $('event-start').value = toLocalInput(start.toISOString());
        $('event-end').value = toLocalInput(end.toISOString());
        openDialog();
    }

    async function editEvent(id) {
        try {
            const response = await api.get('/events/' + id);
            fillForm(response.data);
            openDialog();
        } catch (error) {
            toast(error.message);
        }
    }

    // Moving the start keeps the event's length, like most calendars.
    let lastStart = null;
    $('event-start').addEventListener('focus', () => { lastStart = $('event-start').value; });
    $('event-start').addEventListener('change', () => {
        const start = $('event-start').value;
        const end = $('event-end').value;
        if (start && end && lastStart) {
            const length = new Date(end) - new Date(lastStart);
            if (length > 0) $('event-end').value = toLocalInput(new Date(new Date(start).getTime() + length).toISOString());
        }
        lastStart = start;
    });

    $('event-form').addEventListener('submit', async (submitEvent) => {
        submitEvent.preventDefault();
        formError('');

        const recurrence = $('event-recurrence').value;
        const payload = {
            title: $('event-title').value.trim(),
            description: $('event-description').value.trim() || null,
            starts_at: fromLocalInput($('event-start').value),
            ends_at: fromLocalInput($('event-end').value),
            recurrence,
            recurrence_interval: Number($('event-interval').value) || 1,
            recurrence_until: recurrence === 'none' ? null : ($('event-until').value || null),
        };

        try {
            if (editingId) await api.patch('/events/' + editingId, payload);
            else await api.post('/events', payload);
            dialog.close();
            toast(editingId ? 'Event updated' : 'Event added');
            await load();
        } catch (error) {
            formError(error.message);
        }
    });

    $('event-delete').addEventListener('click', () => {
        if (!editingId) return;
        const id = editingId;
        const series = $('event-recurrence').value !== 'none';
        const name = $('event-title').value.trim() || 'event';
        dialog.close();
        hiddenEvents.add(id);
        render();
        undoable(`Deleted "${name}"${series ? ' and every repeat' : ''}`, {
            commit: async (keepalive) => {
                await api.del('/events/' + id, { keepalive });
                hiddenEvents.delete(id);
                if (!keepalive) await load();
            },
            undo: () => { hiddenEvents.delete(id); render(); },
        });
    });

    $('event-recurrence').addEventListener('change', syncRecurrenceFields);
    $('event-cancel').addEventListener('click', () => dialog.close());
    $('event-close').addEventListener('click', () => dialog.close());
    dialog.addEventListener('click', (event) => { if (event.target === dialog) dialog.close(); });

    // ---------------------------------------------------------------------------------------------
    // navigation & clicks
    // ---------------------------------------------------------------------------------------------

    function step(direction) {
        focus = view === 'week'
            ? addDays(focus, 7 * direction)
            : new Date(focus.getFullYear(), focus.getMonth() + direction, 1);
        load();
    }

    function setView(next, date) {
        view = next;
        localStorage.setItem(VIEW_KEY, view);
        if (date) focus = date;
        load();
    }

    $('cal-prev').addEventListener('click', () => step(-1));
    $('cal-next').addEventListener('click', () => step(1));
    $('cal-today').addEventListener('click', () => { focus = startOfDay(new Date()); highlight = null; load(); });
    $('cal-new').addEventListener('click', () => {
        const today = startOfDay(new Date());
        const inView = view === 'month' ? focus.getMonth() === today.getMonth() && focus.getFullYear() === today.getFullYear() : dayKey(weekStart(focus)) === dayKey(weekStart(today));
        newEventAt(inView ? today : (view === 'week' ? weekStart(focus) : focus), Math.min(new Date().getHours() + 1, 23));
    });
    $('cal-view').addEventListener('click', (event) => {
        const button = event.target.closest('[data-view]');
        if (button && button.dataset.view !== view) setView(button.dataset.view);
    });

    shortcut('n', 'New event', () => $('cal-new').click(), 'Calendar');
    shortcut('t', 'Go to today', () => $('cal-today').click(), 'Calendar');
    shortcut('ArrowLeft', 'Previous month / week', () => step(-1), 'Calendar');
    shortcut('ArrowRight', 'Next month / week', () => step(1), 'Calendar');
    shortcut('m', 'Month view', () => setView('month'), 'Calendar');
    shortcut('w', 'Week view', () => setView('week'), 'Calendar');
    shortcut('l', 'List view', () => setView('agenda'), 'Calendar');
    shortcut('Escape', 'Cancel a drag', null, 'Calendar');

    // clicks anywhere on the calendar: an event, "more", the + on a day, or empty space
    document.querySelector('.cal-page').addEventListener('click', (event) => {
        if (event.target.closest('dialog')) return;
        if (Date.now() - dragEndedAt < 300) return; // the click that ends a drag

        // Phone month grid: the bars are too small to aim at, so any tap opens that day in the list.
        const phoneDay = narrow.matches && view === 'month' && event.target.closest('[data-day]');
        if (phoneDay) { highlight = phoneDay.dataset.day; setView('agenda', parseKey(phoneDay.dataset.day)); return; }

        const ev = event.target.closest('[data-event-id]');
        if (ev) { editEvent(ev.dataset.eventId); return; }

        const more = event.target.closest('[data-more]');
        if (more) { setView('week', parseKey(more.dataset.more)); return; }

        const goto = event.target.closest('[data-goto]');
        if (goto) { newEventAt(parseKey(goto.dataset.goto)); return; }

        const add = event.target.closest('[data-add]');
        if (add) { newEventAt(parseKey(add.dataset.add)); return; }

        if (event.target.closest('a')) return;

        const day = event.target.closest('[data-day]');
        if (day) { newEventAt(parseKey(day.dataset.day)); return; }

        const col = event.target.closest('[data-col]');
        if (col && event.target === col) {
            const minutes = Math.floor((event.offsetY / HOUR_PX) * 60 / 30) * 30; // snap to 30 minutes
            newEventAt(parseKey(col.dataset.col), Math.floor(minutes / 60), minutes % 60);
        }
    });

    // ---------------------------------------------------------------------------------------------
    // drag to move (month: to another day; week: to another day/time) and drag the bottom edge to resize (week)
    // A recurring event moves as a whole series, like editing it in the dialog. Undo puts it back.
    // ---------------------------------------------------------------------------------------------

    const SNAP_MIN = 15;
    let drag = null;
    let dragEndedAt = 0;

    function minutesAt(col, clientY) {
        const y = clientY - col.getBoundingClientRect().top;
        return Math.max(0, Math.min(24 * 60 - SNAP_MIN, Math.round((y / HOUR_PX) * 60 / SNAP_MIN) * SNAP_MIN));
    }

    function shiftIso(iso, ms) {
        return new Date(new Date(iso).getTime() + ms).toISOString();
    }

    /** Moving by whole days keeps the wall-clock time across daylight-saving changes. */
    function shiftDays(iso, days) {
        const d = new Date(iso);
        d.setDate(d.getDate() + days);
        return d.toISOString();
    }

    document.querySelector('.cal-page').addEventListener('pointerdown', (event) => {
        if (event.button !== 0 || narrow.matches || view === 'agenda') return;
        const chip = event.target.closest('.ev[data-event-id], .week-ev[data-event-id]');
        if (!chip) return;
        drag = {
            chip,
            id: Number(chip.dataset.eventId),
            start: chip.dataset.start,
            end: chip.dataset.end,
            resize: !!event.target.closest('.resize'),
            x: event.clientX,
            y: event.clientY,
            grabOffset: chip.classList.contains('week-ev') ? event.clientY - chip.getBoundingClientRect().top : 0,
            moving: false,
            ghost: null,
            target: null,
        };
    });

    document.addEventListener('pointermove', (event) => {
        if (!drag) return;
        if (!drag.moving) {
            if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 5) return;
            drag.moving = true;
            document.body.classList.add('cal-dragging');
            drag.chip.classList.add('dragging');
            if (view === 'month') {
                drag.ghost = drag.chip.cloneNode(true);
                drag.ghost.classList.add('drag-ghost');
                drag.ghost.style.width = drag.chip.offsetWidth + 'px';
                document.body.append(drag.ghost);
            }
        }
        event.preventDefault();
        const under = document.elementFromPoint(event.clientX, event.clientY);

        if (view === 'month') {
            drag.ghost.style.left = event.clientX - 12 + 'px';
            drag.ghost.style.top = event.clientY - 10 + 'px';
            const day = under && under.closest('[data-day]');
            document.querySelectorAll('.cal-day.drop').forEach((n) => n !== day && n.classList.remove('drop'));
            if (day) day.classList.add('drop');
            drag.target = day ? day.dataset.day : null;
            return;
        }

        // week view: the block itself follows the pointer, snapped to 15 minutes
        const length = (new Date(drag.end) - new Date(drag.start)) / 60000;
        if (drag.resize) {
            const col = drag.chip.parentElement;
            const startMin = (new Date(drag.start) - parseKey(col.dataset.col)) / 60000;
            const y = event.clientY - col.getBoundingClientRect().top;
            const endMin = Math.min(24 * 60, Math.max(startMin + SNAP_MIN, Math.round((y / HOUR_PX) * 60 / SNAP_MIN) * SNAP_MIN));
            drag.chip.style.height = ((endMin - startMin) / 60) * HOUR_PX - 2 + 'px';
            drag.target = { day: col.dataset.col, endMin };
            return;
        }
        const col = under && under.closest('[data-col]');
        if (!col) return;
        if (drag.chip.parentElement !== col) col.append(drag.chip);
        const minutes = minutesAt(col, event.clientY - drag.grabOffset + 4);
        drag.chip.style.top = (minutes / 60) * HOUR_PX + 'px';
        drag.chip.style.left = '2px';
        drag.chip.style.width = 'calc(100% - 4px)';
        drag.chip.querySelector('span').textContent = new Date(2000, 0, 1, 0, minutes).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
            + ' – ' + new Date(2000, 0, 1, 0, minutes + length).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        drag.target = { day: col.dataset.col, minutes };
    });

    async function finishDrag() {
        const d = drag;
        drag = null;
        document.body.classList.remove('cal-dragging');
        document.querySelectorAll('.cal-day.drop').forEach((n) => n.classList.remove('drop'));
        if (!d || !d.moving) return;
        dragEndedAt = Date.now();
        if (d.ghost) d.ghost.remove();
        d.chip.classList.remove('dragging');
        if (!d.target) { render(); return; }

        // how far the occurrence moved (or how much longer it got)
        let startShift = 0;
        let endShift = 0;
        let days = 0;
        if (view === 'month') {
            days = Math.round((parseKey(d.target) - startOfDay(new Date(d.start))) / 86400000);
        } else if (d.resize) {
            const newEnd = parseKey(d.target.day).getTime() + d.target.endMin * 60000;
            endShift = newEnd - new Date(d.end).getTime();
        } else {
            const newStart = parseKey(d.target.day).getTime() + d.target.minutes * 60000;
            startShift = endShift = newStart - new Date(d.start).getTime();
        }
        if (!days && !startShift && !endShift) { render(); return; }

        try {
            const series = (await api.get('/events/' + d.id)).data;
            const before = { starts_at: series.starts_at, ends_at: series.ends_at, recurrence_until: series.recurrence_until ? series.recurrence_until.slice(0, 10) : null };
            const after = days
                ? { starts_at: shiftDays(series.starts_at, days), ends_at: shiftDays(series.ends_at, days) }
                : { starts_at: shiftIso(series.starts_at, startShift), ends_at: shiftIso(series.ends_at, endShift) };
            if (series.recurrence !== 'none' && before.recurrence_until && (days || startShift)) {
                const until = parseKey(before.recurrence_until);
                until.setDate(until.getDate() + (days || Math.round(startShift / 86400000)));
                after.recurrence_until = dayKey(until);
            }
            await api.patch('/events/' + d.id, after);
            await load();
            const what = d.resize ? 'Changed the length of' : 'Moved';
            toast(`${what} "${series.title}"${series.recurrence !== 'none' ? ' (every repeat)' : ''}`, {
                label: 'Undo',
                onClick: async () => {
                    try {
                        await api.patch('/events/' + d.id, before);
                        await load();
                    } catch (error) {
                        toast(error.message);
                    }
                },
            }, 6000);
        } catch (error) {
            toast(error.message);
            await load();
        }
    }

    document.addEventListener('pointerup', finishDrag);
    document.addEventListener('pointercancel', finishDrag);
    document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape' && drag && drag.moving) {
            drag.target = null;
            finishDrag();
        }
    });

    // keep the "now" line moving
    setInterval(() => { if (view === 'week' && !dialog.open) renderWeek(); }, 5 * 60 * 1000);

    // ---------------------------------------------------------------------------------------------
    // start
    // ---------------------------------------------------------------------------------------------

    function fromHash() {
        const date = parseKey(location.hash.slice(1));
        if (date) {
            focus = date;
            highlight = dayKey(date);
        }
    }

    window.addEventListener('hashchange', () => { fromHash(); load(); });
    fromHash();
    load();

    // links from quick search: /calendar?new=1 opens a new event, /calendar?event=<id>#<date> opens that event
    const params = new URLSearchParams(location.search);
    if (params.has('new') || params.has('event')) history.replaceState(null, '', location.pathname + location.hash);
    if (params.has('new')) $('cal-new').click();
    else if (Number(params.get('event'))) editEvent(Number(params.get('event')));
})();
