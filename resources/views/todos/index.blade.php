@extends('layouts.app')

@section('title', 'To-dos')

@section('content')
    <h1>To-dos</h1>

    <section class="panel">
        <form id="todo-form" class="row" autocomplete="off">
            <input id="todo-title" type="text" maxlength="150" required placeholder="What needs doing?" aria-label="Title" class="grow">
            <input id="todo-due" type="datetime-local" aria-label="Due date">
            <select id="todo-priority" aria-label="Priority">
                <option value="low">Low</option>
                <option value="medium" selected>Medium</option>
                <option value="high">High</option>
            </select>
            <button type="submit" class="btn primary">Add</button>
        </form>
        <p id="todo-error" class="error" hidden></p>
    </section>

    <section class="panel">
        <div class="tabs" id="todo-filter" role="tablist">
            <button type="button" class="tab active" data-status="all">All</button>
            <button type="button" class="tab" data-status="open">Open</button>
            <button type="button" class="tab" data-status="overdue">Overdue</button>
            <button type="button" class="tab" data-status="done">Done</button>
        </div>

        <ul id="todo-list" class="list"></ul>
    </section>
@endsection

@push('scripts')
    <script src="{{ asset('js/todos.js') }}"></script>
@endpush
