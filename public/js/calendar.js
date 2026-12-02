(function () {
    'use strict';

    const { api, qs, esc, pad, dayKey, toLocalInput, fromLocalInput, fmtTime, fmtDay, toast } = NoteIt;
    const $ = (id) => document.getElementById(id);

    const MAX_CHIPS_PER_DAY = 3;

    let viewMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
    let editingId = null;

    // ---- month grid --------------------------------------------------------

    /** First cell of the grid: the Monday on or before the 1st of the month. */
    function gridStart(month) {
        const start = new Date(month.getFullYear(), month.getMonth(), 1);
        const offset = (start.getDay() + 6) % 7; // Monday = 0
        start.setDate(start.getDate() - offset);
        return start;
    }

    function groupByDay(calendar) {
        const days = {};
        const bucket = (key) => (days[key] = days[key] || { events: [], todos: [] });

        calendar.events.forEach((occurrence) => bucket(dayKey(new Date(occurrence.start))).events.push(occurrence));
        calendar.todos.forEach((todo) => bucket(dayKey(new Date(todo.due_at))).todos.push(todo));

        return days;
    }

    function renderGrid(calendar) {
        const days = groupByDay(calendar);
        const start = gridStart(viewMonth);
        const todayKey = dayKey(new Date());
        const weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

        let html = weekdays.map((name) => `<div class="cal-head">${name}</div>`).join('');

        for (let i = 0; i < 42; i++) {
            const date = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
            const key = dayKey(date);
            const entry = days[key] || { events: [], todos: [] };
            const classes = ['cal-day'];
            if (date.getMonth() !== viewMonth.getMonth()) classes.push('other');
            if (key === todayKey) classes.push('today');

            const chips = [
                ...entry.events.map((o) => `<button type="button" class="chip-event" data-event-id="${o.event_id}">${esc(fmtTime(o.start))} ${esc(o.title)}${o.is_recurring ? ' ↻' : ''}</button>`),
                ...entry.todos.map((t) => `<span class="chip-todo ${t.is_done ? 'done' : ''}">${t.is_done ? '☑' : '☐'} ${esc(t.title)}</span>`),
            ];
            const visible = chips.slice(0, MAX_CHIPS_PER_DAY).join('');
            const more = chips.length > MAX_CHIPS_PER_DAY ? `<span class="more">+${chips.length - MAX_CHIPS_PER_DAY} more</span>` : '';

            html += `<div class="${classes.join(' ')}" data-day="${key}"><span class="num">${date.getDate()}</span>${visible}${more}</div>`;
        }

        $('cal-grid').innerHTML = html;
        $('cal-title').textContent = viewMonth.toLocaleDateString([], { month: 'long', year: 'numeric' });
    }

    function renderConflicts(conflicts) {
        const list = $('conflict-list');

        list.innerHTML = conflicts.length
            ? conflicts.map((c) => `<li><strong>${esc(c.first.title)}</strong> overlaps <strong>${esc(c.second.title)}</strong><small>${esc(fmtDay(c.first.start))}, ${esc(fmtTime(c.first.start))}–${esc(fmtTime(c.first.end))} / ${esc(fmtTime(c.second.start))}–${esc(fmtTime(c.second.end))}</small></li>`).join('')
            : '<li class="empty">None 🎉</li>';
    }

    async function loadMonth() {
        const start = gridStart(viewMonth);
        const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 42);

        try {
            const response = await api.get('/calendar' + qs({ from: start.toISOString(), to: end.toISOString() }));
            renderGrid(response.data);
            renderConflicts(response.data.conflicts);
        } catch (error) {
            showError(error.message);
        }
    }

    // ---- event form --------------------------------------------------------

    function showError(message) {
        const node = $('event-error');
        node.textContent = message;
        node.hidden = !message;
    }

    function syncRecurrenceFields() {
        $('recurrence-extra').hidden = $('event-recurrence').value === 'none';
    }

    function fillForm(event) {
        editingId = event ? event.id : null;

        $('event-form-title').textContent = event ? 'Edit event' : 'New event';
        $('event-title').value = event ? event.title : '';
        $('event-start').value = event ? toLocalInput(event.starts_at) : '';
        $('event-end').value = event ? toLocalInput(event.ends_at) : '';
        $('event-recurrence').value = event ? event.recurrence : 'none';
        $('event-interval').value = event ? event.recurrence_interval : 1;
        $('event-until').value = event && event.recurrence_until ? event.recurrence_until : '';
        $('event-description').value = event ? (event.description ?? '') : '';
        $('event-delete').hidden = !event;
        $('event-note').hidden = !(event && event.recurrence !== 'none');

        showError('');
        syncRecurrenceFields();
    }

    function prefillForDay(key) {
        fillForm(null);
        $('event-start').value = key + 'T09:00';
        $('event-end').value = key + 'T10:00';
        $('event-title').focus();
    }

    async function saveEvent(submitEvent) {
        submitEvent.preventDefault();
        showError('');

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
            if (editingId) {
                await api.patch('/events/' + editingId, payload);
            } else {
                await api.post('/events', payload);
            }

            fillForm(null);
            await loadMonth();
            toast('Event saved');
        } catch (error) {
            showError(error.message);
        }
    }

    async function deleteEvent() {
        if (!editingId || !confirm('Delete this event' + ($('event-recurrence').value !== 'none' ? ' and every repeat' : '') + '?')) return;

        try {
            await api.del('/events/' + editingId);
            fillForm(null);
            await loadMonth();
            toast('Event deleted');
        } catch (error) {
            showError(error.message);
        }
    }

    // ---- wiring ------------------------------------------------------------

    $('cal-prev').addEventListener('click', () => { viewMonth = new Date(viewMonth.getFullYear(), viewMonth.getMonth() - 1, 1); loadMonth(); });
    $('cal-next').addEventListener('click', () => { viewMonth = new Date(viewMonth.getFullYear(), viewMonth.getMonth() + 1, 1); loadMonth(); });
    $('cal-today').addEventListener('click', () => { const now = new Date(); viewMonth = new Date(now.getFullYear(), now.getMonth(), 1); loadMonth(); });

    $('cal-grid').addEventListener('click', async (event) => {
        const chip = event.target.closest('[data-event-id]');

        if (chip) {
            try {
                const response = await api.get('/events/' + chip.dataset.eventId);
                fillForm(response.data);
            } catch (error) {
                showError(error.message);
            }
            return;
        }

        const day = event.target.closest('[data-day]');
        if (day) prefillForDay(day.dataset.day);
    });

    $('event-form').addEventListener('submit', saveEvent);
    $('event-delete').addEventListener('click', deleteEvent);
    $('event-clear').addEventListener('click', () => fillForm(null));
    $('event-recurrence').addEventListener('change', syncRecurrenceFields);

    fillForm(null);
    loadMonth();
})();
