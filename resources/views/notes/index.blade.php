@extends('layouts.app')

@section('title', 'Notes')
@section('main-class', 'notes-main')

@section('sidebar')
    <div class="sb-search">
        <input id="note-search" type="search" placeholder="Search pages…" aria-label="Search pages">
    </div>

    <div id="tag-filter" class="chips sb-tags" aria-label="Filter by tag"></div>

    <div id="pinned-section" class="sb-section" hidden>
        <div class="sb-label">Pinned</div>
        <ul id="pinned-list" class="tree"></ul>
    </div>

    <div class="sb-section">
        <div class="sb-label">
            <span id="tree-label">Pages</span>
            <button id="note-new" type="button" class="icon-btn" title="New page" aria-label="New page">＋</button>
        </div>
        <ul id="page-tree" class="tree" aria-label="Pages"><li class="sk-tree" aria-hidden="true"><span class="sk round"></span><span class="sk" style="--w:70%"></span></li><li class="sk-tree" aria-hidden="true"><span class="sk round"></span><span class="sk" style="--w:55%"></span></li><li class="sk-tree" aria-hidden="true"><span class="sk round"></span><span class="sk" style="--w:62%"></span></li></ul>
        <button id="note-new-bottom" type="button" class="tree-add">＋ New page</button>
    </div>
@endsection

@section('content')
    <div class="page-bar">
        <nav id="crumbs" class="crumbs" aria-label="Breadcrumb"></nav>
        <span id="save-status" class="save-status" aria-live="polite"></span>
        <button id="pin-btn" type="button" class="icon-btn" hidden title="Pin to sidebar" aria-pressed="false">☆</button>
        <button id="menu-btn" type="button" class="icon-btn" hidden title="More" aria-haspopup="menu">⋯</button>
    </div>

    <div id="empty-state" class="empty-state" hidden>
        <div class="empty-emoji">📝</div>
        <h2>No page selected</h2>
        <p class="muted">Pick a page from the sidebar or start a new one.</p>
        <button id="empty-new" type="button" class="btn primary">＋ New page</button>
    </div>

    <div id="page-skeleton" class="page sk-page" aria-busy="true" aria-label="Loading page">
        <span class="sk icon"></span><span class="sk title"></span>
        <span class="sk" style="--w:90%"></span><span class="sk" style="--w:75%"></span><span class="sk" style="--w:82%"></span><span class="sk" style="--w:40%"></span>
    </div>

    <article id="page" class="page" hidden>
        <div class="page-head">
            <button id="page-icon" type="button" class="page-icon" title="Change icon" aria-label="Change icon"></button>
            <button id="add-icon" type="button" class="ghost-action">☺ Add icon</button>
            <h1 id="page-title" class="page-title" contenteditable="true" spellcheck="true" data-placeholder="Untitled" role="textbox" aria-label="Page title"></h1>

            <div class="page-props">
                <span class="prop-label">Tags</span>
                <div id="page-tags" class="chips"></div>
                <input id="tag-input" type="text" maxlength="40" placeholder="Add a tag…" aria-label="Add a tag" list="tag-options">
                <datalist id="tag-options"></datalist>
            </div>
        </div>

        <div id="editor" class="editor" aria-label="Page content"></div>

        <section id="subpages" class="subpages" hidden>
            <div class="sb-label">Sub-pages</div>
            <ul id="subpage-list"></ul>
        </section>
        <button id="add-subpage" type="button" class="ghost-action">＋ Add a sub-page</button>
    </article>

    {{-- popovers --}}
    <div id="page-menu" class="menu" role="menu" hidden>
        <button type="button" data-action="subpage" role="menuitem">📄 Add sub-page</button>
        <button type="button" data-action="move" role="menuitem">↪ Move to…</button>
        <button type="button" data-action="delete" role="menuitem" class="danger">🗑 Delete</button>
        <div id="page-meta" class="menu-meta"></div>
    </div>

    <div id="move-menu" class="menu move-menu" hidden>
        <input id="move-search" type="search" placeholder="Move page to…" aria-label="Move page to">
        <div id="move-list" class="menu-scroll"></div>
    </div>

    <div id="emoji-picker" class="menu emoji-picker" hidden>
        <div id="emoji-grid" class="emoji-grid"></div>
        <button type="button" id="emoji-remove" class="btn small ghost">Remove icon</button>
    </div>

    <div id="slash-menu" class="menu slash-menu" role="listbox" hidden></div>
@endsection

@push('scripts')
    <script src="{{ asset('js/editor.js') }}"></script>
    <script src="{{ asset('js/notes.js') }}"></script>
@endpush
