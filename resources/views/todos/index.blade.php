@extends('layouts.app')

@section('title', 'To-dos')
@section('main-class', 'page-wrap wide')

@section('content')
    <header class="hero">
        <div class="hero-icon" aria-hidden="true">☑️</div>
        <h1>To-dos</h1>
        <p id="todo-summary" class="hero-sub">Loading…</p>
    </header>

    <div class="db-bar">
        <div class="seg" id="todo-view" role="group" aria-label="View">
            <button type="button" class="seg-btn active" data-view="list" aria-pressed="true">☰ List</button>
            <button type="button" class="seg-btn" data-view="board" aria-pressed="false">▦ Board</button>
        </div>

        <div class="db-filters" id="todo-filter" role="group" aria-label="Show">
            <button type="button" class="db-tab active" data-status="all">All <span class="count" data-count="all"></span></button>
            <button type="button" class="db-tab" data-status="open">Open <span class="count" data-count="open"></span></button>
            <button type="button" class="db-tab" data-status="overdue">Overdue <span class="count" data-count="overdue"></span></button>
            <button type="button" class="db-tab" data-status="done">Done <span class="count" data-count="done"></span></button>
        </div>

        <input id="todo-search" type="search" class="db-search" placeholder="Search…" aria-label="Search to-dos">
        <button id="todo-new" type="button" class="btn primary">New</button>
    </div>

    {{-- List (table) view --}}
    <section id="todo-table" class="db-table" aria-label="To-dos">
        {{-- column titles are visual only: every control in a row has its own label --}}
        <div class="db-row db-head" aria-hidden="true">
            <span class="db-cell c-check"></span>
            <span class="db-cell c-name">Aa&nbsp; Name</span>
            <span class="db-cell c-due">📅&nbsp; Due</span>
            <span class="db-cell c-pri">◉&nbsp; Priority</span>
            <span class="db-cell c-act"></span>
        </div>
        <div id="todo-rows" role="list" aria-busy="true"><div class="sk-row" aria-hidden="true"><span class="sk round"></span><span class="sk" style="--w:45%"></span></div><div class="sk-row" aria-hidden="true"><span class="sk round"></span><span class="sk" style="--w:60%"></span></div><div class="sk-row" aria-hidden="true"><span class="sk round"></span><span class="sk" style="--w:35%"></span></div><div class="sk-row" aria-hidden="true"><span class="sk round"></span><span class="sk" style="--w:50%"></span></div></div>
        <form id="todo-form" class="db-row db-new" autocomplete="off">
            <span class="db-cell c-check quick-plus">＋</span>
            <input id="todo-title" class="db-cell c-name cell-input" type="text" maxlength="150" placeholder="New to-do" aria-label="New to-do title">
            <input id="todo-due" class="db-cell c-due cell-input due-input empty" type="datetime-local" aria-label="Due date">
            <select id="todo-priority" class="db-cell c-pri cell-input" aria-label="Priority">
                <option value="low">Low</option>
                <option value="medium" selected>Medium</option>
                <option value="high">High</option>
            </select>
            <span class="db-cell c-act"><button type="submit" class="btn small">Add</button></span>
        </form>
    </section>

    {{-- Board view, grouped by priority --}}
    <div id="todo-board" class="board" hidden></div>

    <p id="todo-error" class="error" hidden></p>

    {{-- Side peek for one to-do --}}
    <dialog id="peek" class="peek" aria-labelledby="peek-title">
        <form method="dialog" class="peek-top">
            <span class="muted small">To-do</span>
            <button type="submit" class="icon-btn" aria-label="Close">✕</button>
        </form>
        <div class="peek-body">
            <div class="peek-title-row">
                <input id="peek-done" type="checkbox" aria-label="Done">
                <input id="peek-title" class="peek-title" type="text" maxlength="150" aria-label="Title">
            </div>
            <div class="props">
                <label class="prop"><span class="prop-name">📅 Due</span><input id="peek-due" type="datetime-local"></label>
                <label class="prop"><span class="prop-name">◉ Priority</span>
                    <select id="peek-priority"><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option></select>
                </label>
                <div class="prop"><span class="prop-name">⏱ Status</span><span id="peek-status"></span></div>
                <div class="prop"><span class="prop-name">🕘 Created</span><span id="peek-created" class="muted"></span></div>
            </div>
            <textarea id="peek-description" class="peek-desc" rows="8" maxlength="2000" placeholder="Add notes…" aria-label="Notes"></textarea>
            <div class="peek-foot">
                <span id="peek-saved" class="muted small"></span>
                <button id="peek-delete" type="button" class="btn small danger">Delete</button>
            </div>
        </div>
    </dialog>
@endsection

@push('scripts')
    <script type="module" src="{{ asset('js/todos.js') }}"></script>
@endpush
