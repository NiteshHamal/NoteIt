<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>@yield('title', 'NoteIt') · NoteIt</title>
    <link rel="stylesheet" href="{{ asset('css/noteit.css') }}">
</head>
<body class="guest">
    <main class="auth-card">
        <h1 class="brand big">NoteIt</h1>
        <p class="muted">Notes, to-dos and calendar in one place.</p>
        @yield('content')
    </main>
</body>
</html>
