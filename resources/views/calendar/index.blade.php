@extends('layouts.app')

@section('title', 'Calendar')

@section('content')
    <div class="calendar-head">
        <h1 id="cal-title">Calendar</h1>
        <div class="actions">
            <button id="cal-prev" type="button" class="btn" aria-label="Previous month">‹</button>
            <button id="cal-today" type="button" class="btn">Today</button>
            <button id="cal-next" type="button" class="btn" aria-label="Next month">›</button>
        </div>
    </div>

    <div class="split calendar-split">
        <section class="panel">
            <div id="cal-grid" class="cal-grid"></div>
            <p class="muted small">Click a day to add an event, or click an event to edit it. ☐ marks a to-do due that day.</p>
        </section>

        <aside>
            <section class="panel">
                <h2 id="event-form-title">New event</h2>
                <form id="event-form" class="stack" autocomplete="off">
                    <input id="event-title" type="text" maxlength="150" required placeholder="Title" aria-label="Title">
                    <label>Starts <input id="event-start" type="datetime-local" required></label>
                    <label>Ends <input id="event-end" type="datetime-local" required></label>
                    <label>Repeats
                        <select id="event-recurrence">
                            <option value="none">Does not repeat</option>
                            <option value="daily">Daily</option>
                            <option value="weekly">Weekly</option>
                            <option value="monthly">Monthly</option>
                        </select>
                    </label>
                    <div id="recurrence-extra" class="row" hidden>
                        <label>Every <input id="event-interval" type="number" min="1" max="52" value="1"></label>
                        <label>Until <input id="event-until" type="date"></label>
                    </div>
                    <textarea id="event-description" rows="3" placeholder="Description (optional)" aria-label="Description"></textarea>

                    <p id="event-note" class="muted small" hidden>Changes apply to the whole series.</p>
                    <p id="event-error" class="error" hidden></p>

                    <div class="actions">
                        <button type="submit" class="btn primary">Save</button>
                        <button id="event-delete" type="button" class="btn danger" hidden>Delete</button>
                        <button id="event-clear" type="button" class="btn">Clear</button>
                    </div>
                </form>
            </section>

            <section class="panel">
                <h2>Clashes this month</h2>
                <ul id="conflict-list" class="list"><li class="empty">None 🎉</li></ul>
            </section>
        </aside>
    </div>
@endsection

@push('scripts')
    <script src="{{ asset('js/calendar.js') }}"></script>
@endpush
