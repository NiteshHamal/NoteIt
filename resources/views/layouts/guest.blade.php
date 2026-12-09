<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>@yield('title', 'NoteIt') · NoteIt</title>
    <link rel="icon" href="{{ asset('favicon.svg') }}" type="image/svg+xml">
    @include('partials.theme')
    @include('partials.pwa')
    <link rel="stylesheet" href="{{ asset('css/noteit.css') }}">
</head>
<body class="guest">
    <main class="auth-card">
        <img class="auth-logo" src="{{ asset('favicon.svg') }}" alt="" width="56" height="56">
        <h1 class="brand big">NoteIt</h1>
        <p class="muted">Notes, to-dos and calendar in one place.</p>
        @yield('content')
    </main>
    <script>
        // Signed out (or about to sign in): drop any saved copies of the last user's pages and data.
        if ('caches' in window) ['noteit-pages', 'noteit-data'].forEach(function (name) { caches.delete(name); });
    </script>
</body>
</html>
