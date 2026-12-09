<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>@yield('title', 'NoteIt') · NoteIt</title>
    <link rel="icon" href="{{ asset('favicon.svg') }}" type="image/svg+xml">
    @include('partials.theme')
    <link rel="stylesheet" href="{{ asset('css/noteit.css') }}">
</head>
<body class="guest">
    <main class="auth-card">
        <img class="auth-logo" src="{{ asset('favicon.svg') }}" alt="" width="56" height="56">
        <h1 class="brand big">NoteIt</h1>
        <p class="muted">Notes, to-dos and calendar in one place.</p>
        @yield('content')
    </main>
</body>
</html>
