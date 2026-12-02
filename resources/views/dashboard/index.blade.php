@extends('layouts.app')

@section('title', 'Dashboard')

@section('content')
    <h1>Hello, {{ auth()->user()->name }}</h1>

    <section class="stats">
        <div class="stat"><span id="stat-notes">–</span><small>Notes</small></div>
        <div class="stat"><span id="stat-todos">–</span><small>Open to-dos</small></div>
        <div class="stat"><span id="stat-events">–</span><small>Events in the next 7 days</small></div>
        <div class="stat"><span id="stat-conflicts">–</span><small>Clashes in the next 7 days</small></div>
    </section>

    <div class="grid-3">
        <section class="panel">
            <h2>Next 7 days</h2>
            <ul id="agenda" class="list"><li class="empty">Loading…</li></ul>
            <p><a href="{{ route('calendar') }}">Open calendar →</a></p>
        </section>

        <section class="panel">
            <h2>Open to-dos</h2>
            <ul id="dash-todos" class="list"><li class="empty">Loading…</li></ul>
            <p><a href="{{ route('todos') }}">All to-dos →</a></p>
        </section>

        <section class="panel">
            <h2>Recent notes</h2>
            <ul id="dash-notes" class="list"><li class="empty">Loading…</li></ul>
            <p><a href="{{ route('notes') }}">All notes →</a></p>
        </section>
    </div>
@endsection

@push('scripts')
    <script src="{{ asset('js/dashboard.js') }}"></script>
@endpush
