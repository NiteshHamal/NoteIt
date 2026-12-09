@extends('layouts.app')

@section('title', 'Calendar')
@section('main-class', 'cal-page')

@section('content')
    <header class="cal-top">
        <h1 id="cal-title" class="cal-title">Calendar</h1>
        <div class="cal-controls">
            <button id="cal-today" type="button" class="btn small">Today</button>
            <button id="cal-prev" type="button" class="icon-btn nav-btn" aria-label="Previous">‹</button>
            <button id="cal-next" type="button" class="icon-btn nav-btn" aria-label="Next">›</button>
            <div class="seg" id="cal-view" role="group" aria-label="View">
                <button type="button" class="seg-btn" data-view="month" aria-pressed="false">Month</button>
                <button type="button" class="seg-btn" data-view="week" aria-pressed="false">Week</button>
                <button type="button" class="seg-btn" data-view="agenda" aria-pressed="false">List</button>
            </div>
            <button id="cal-new" type="button" class="btn primary small">＋ New event</button>
        </div>
    </header>

    <div id="clash-banner" class="callout warn" hidden></div>
    <p id="cal-error" class="error" hidden></p>

    <div id="cal-month" class="cal-month" hidden>
        <div class="cal-weekdays">
            <span>Mon</span><span>Tue</span><span>Wed</span><span>Thu</span><span>Fri</span><span>Sat</span><span>Sun</span>
        </div>
        <div id="cal-grid" class="cal-grid"></div>
    </div>

    <div id="cal-week" class="cal-week" hidden>
        <div id="week-head" class="week-head"></div>
        <div id="week-allday" class="week-allday"></div>
        <div id="week-scroll" class="week-scroll">
            <div id="week-body" class="week-body"></div>
        </div>
    </div>

    <div id="cal-agenda" class="cal-agenda" hidden></div>

    <p class="cal-hint muted small">Click a day or a time slot to add an event · click an event to edit it, drag it to move it (or its bottom edge in week view to change its length) · ☐ is a to-do due that day</p>

    {{-- Event editor --}}
    <dialog id="event-dialog" class="modal" aria-labelledby="event-title">
        <form id="event-form" autocomplete="off">
            <div class="modal-head">
                <span id="event-form-title" class="muted small">New event</span>
                <button type="button" id="event-close" class="icon-btn" aria-label="Close">✕</button>
            </div>

            <input id="event-title" class="modal-title" type="text" maxlength="150" required placeholder="Event name" aria-label="Title">

            <div class="props">
                <label class="prop"><span class="prop-name">🕘 Starts</span><input id="event-start" type="datetime-local" required></label>
                <label class="prop"><span class="prop-name">🕔 Ends</span><input id="event-end" type="datetime-local" required></label>
                <label class="prop"><span class="prop-name">↻ Repeats</span>
                    <select id="event-recurrence">
                        <option value="none">Does not repeat</option>
                        <option value="daily">Daily</option>
                        <option value="weekly">Weekly</option>
                        <option value="monthly">Monthly</option>
                    </select>
                </label>
                <div id="recurrence-extra" hidden>
                    <label class="prop"><span class="prop-name">⇥ Every</span>
                        <span class="inline-field"><input id="event-interval" type="number" min="1" max="52" value="1"> <span id="interval-unit" class="muted">week(s)</span></span>
                    </label>
                    <label class="prop"><span class="prop-name">⏹ Until</span><input id="event-until" type="date"></label>
                </div>
            </div>

            <textarea id="event-description" rows="3" maxlength="2000" placeholder="Add a description…" aria-label="Description"></textarea>

            <p id="event-note" class="muted small" hidden>↻ Changes apply to every event in this series.</p>
            <p id="event-error" class="error" hidden></p>

            <div class="modal-foot">
                <button id="event-delete" type="button" class="btn danger small" hidden>Delete</button>
                <span class="grow"></span>
                <button id="event-cancel" type="button" class="btn small">Cancel</button>
                <button type="submit" class="btn primary small">Save</button>
            </div>
        </form>
    </dialog>
@endsection

@push('scripts')
    <script type="module" src="{{ asset('js/calendar.js') }}"></script>
@endpush
