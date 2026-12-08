@extends('layouts.app')

@section('title', 'Dashboard')
@section('main-class', 'page-wrap')

@section('content')
    <header class="hero">
        <div class="hero-icon" aria-hidden="true">🏠</div>
        <h1 id="greeting" data-name="{{ \Illuminate\Support\Str::before(auth()->user()->name, ' ') }}">Hello, {{ \Illuminate\Support\Str::before(auth()->user()->name, ' ') }}</h1>
        <p id="today-line" class="hero-sub"></p>
    </header>

    <div id="clash-callout" class="callout warn" hidden></div>

    <section class="stat-row" aria-label="Summary">
        <a class="stat-tile" href="{{ route('notes') }}"><span class="stat-icon">📝</span><span id="stat-notes" class="stat-num">–</span><span class="stat-label">Pages</span></a>
        <a class="stat-tile" href="{{ route('todos') }}"><span class="stat-icon">☑️</span><span id="stat-todos" class="stat-num">–</span><span class="stat-label">Open to-dos</span></a>
        <a class="stat-tile" href="{{ route('todos') }}#overdue"><span class="stat-icon">⏰</span><span id="stat-overdue" class="stat-num">–</span><span class="stat-label">Overdue</span></a>
        <a class="stat-tile" href="{{ route('calendar') }}"><span class="stat-icon">📅</span><span id="stat-events" class="stat-num">–</span><span class="stat-label">Events in the next 7 days</span></a>
    </section>

    <section class="dash-section">
        <h2 class="section-h"><span>🕘 Jump back in</span><a href="{{ route('notes') }}">All pages</a></h2>
        <div id="recent-pages" class="card-row"><div class="skeleton-card"></div><div class="skeleton-card"></div><div class="skeleton-card"></div></div>
    </section>

    <div class="dash-cols">
        <section class="dash-section">
            <h2 class="section-h"><span>📅 Coming up</span><a href="{{ route('calendar') }}">Open calendar</a></h2>
            <div id="agenda" class="agenda"><p class="muted">Loading…</p></div>
        </section>

        <section class="dash-section">
            <h2 class="section-h"><span>☑️ To-dos</span><a href="{{ route('todos') }}">All to-dos</a></h2>
            <ul id="dash-todos" class="check-list"></ul>
            <form id="quick-todo" class="quick-add" autocomplete="off">
                <span class="quick-plus">＋</span>
                <input id="quick-todo-title" type="text" maxlength="150" placeholder="Add a to-do and press Enter" aria-label="New to-do">
            </form>
        </section>
    </div>

    {{-- Filled from the notifier microservice; stays hidden when it isn't configured. --}}
    <section id="reminders-section" class="dash-section" hidden>
        <h2 class="section-h"><span>🔔 Reminders</span></h2>
        <ul id="reminders" class="check-list"></ul>
    </section>
@endsection

@push('scripts')
    <script src="{{ asset('js/dashboard.js') }}"></script>
@endpush
