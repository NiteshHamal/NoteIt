<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="csrf-token" content="{{ csrf_token() }}">
    <title>@yield('title', 'NoteIt') · NoteIt</title>
    <link rel="icon" href="{{ asset('favicon.svg') }}" type="image/svg+xml">
    @include('partials.theme')
    @include('partials.pwa')
    <link rel="stylesheet" href="{{ asset('css/noteit.css') }}">
    {{-- Faster page switches: fetch a page's HTML as soon as its link is hovered or pressed (Chromium; others ignore it).
         Prefetch only, not prerender, so a page's scripts and data still load fresh when it is opened. --}}
    <script type="speculationrules">
        {
            "prefetch": [{
                "where": { "href_matches": "/*" },
                "eagerness": "moderate"
            }]
        }
    </script>
</head>
<body class="app">
    <a class="skip-link" href="#main-content">Skip to content</a>
    <aside id="sidebar" class="sidebar" aria-label="Sidebar">
        <div class="sb-head">
            <a class="brand" href="{{ route('dashboard') }}"><img class="brand-logo" src="{{ asset('favicon.svg') }}" alt="" width="24" height="24"> NoteIt</a>
            <button id="sb-close" type="button" class="icon-btn sb-close" aria-label="Close sidebar">«</button>
        </div>

        <nav class="sb-nav">
            <button type="button" id="palette-open" class="sb-search-btn"><span class="ico" aria-hidden="true">🔍</span> Search <kbd class="kbd" data-mod-key>⌘K</kbd></button>
            <a href="{{ route('dashboard') }}" class="{{ request()->routeIs('dashboard') ? 'active' : '' }}" @if(request()->routeIs('dashboard')) aria-current="page" @endif><span class="ico" aria-hidden="true">🏠</span> Dashboard</a>
            <a href="{{ route('notes') }}" class="{{ request()->routeIs('notes') ? 'active' : '' }}" @if(request()->routeIs('notes')) aria-current="page" @endif><span class="ico" aria-hidden="true">📝</span> Notes</a>
            <a href="{{ route('todos') }}" class="{{ request()->routeIs('todos') ? 'active' : '' }}" @if(request()->routeIs('todos')) aria-current="page" @endif><span class="ico" aria-hidden="true">☑️</span> To-dos</a>
            <a href="{{ route('calendar') }}" class="{{ request()->routeIs('calendar') ? 'active' : '' }}" @if(request()->routeIs('calendar')) aria-current="page" @endif><span class="ico" aria-hidden="true">📅</span> Calendar</a>
        </nav>

        <div class="sb-body">
            @yield('sidebar')
        </div>

        <div class="sb-foot">
            <span class="avatar" aria-hidden="true">{{ mb_strtoupper(mb_substr(auth()->user()->name, 0, 1)) }}</span>
            <span class="sb-user" title="{{ auth()->user()->email }}">{{ auth()->user()->name }}</span>
            <button id="theme-toggle" type="button" class="icon-btn" aria-label="Theme">🖥️</button>
            <form id="logout-form" method="POST" action="{{ route('logout') }}">
                @csrf
                <button type="submit" class="btn small ghost">Log out</button>
            </form>
        </div>
    </aside>
    <div id="sb-backdrop" class="sb-backdrop" hidden></div>

    <div class="main">
        <div id="offline-banner" class="offline-banner" role="status" hidden>
            You’re offline. Showing the copies saved on this device; changes can’t be saved until you’re back online.
        </div>
        <button id="sb-open" type="button" class="icon-btn sb-open" aria-label="Open sidebar">☰</button>
        <main id="main-content" tabindex="-1" class="@yield('main-class', 'container')">
            @yield('content')
        </main>
    </div>

    <div id="toast" class="toast" role="status" aria-live="polite" hidden></div>

    {{-- Quick search / command palette (⌘K or Ctrl+K) --}}
    <dialog id="palette" class="palette" aria-label="Search">
        <div class="palette-input">
            <span aria-hidden="true">🔍</span>
            <input id="palette-q" type="text" placeholder="Search pages, to-dos and events…" autocomplete="off" spellcheck="false"
                   role="combobox" aria-expanded="true" aria-controls="palette-list" aria-autocomplete="list">
            <kbd class="kbd">Esc</kbd>
        </div>
        <ul id="palette-list" class="palette-list" role="listbox" aria-label="Results"></ul>
        <div class="palette-foot muted small"><span><kbd class="kbd">↑</kbd><kbd class="kbd">↓</kbd> move</span><span><kbd class="kbd">↵</kbd> open</span></div>
    </dialog>

    {{-- ES modules, no build step: each page script imports what it needs from js/noteit.js --}}
    <script type="module" src="{{ asset('js/noteit.js') }}"></script>
    <script type="module" src="{{ asset('js/palette.js') }}"></script>
    @stack('scripts')
</body>
</html>
