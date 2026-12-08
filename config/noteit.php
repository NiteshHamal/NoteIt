<?php

/*
|--------------------------------------------------------------------------
| NoteIt settings
|--------------------------------------------------------------------------
| Everything that differs between local, Docker and Azure comes from the environment.
*/

return [

    // Largest page size the list endpoints accept (the web client loads whole lists at once).
    'max_page_size' => (int) env('NOTEIT_MAX_PAGE_SIZE', 500),

    // Longest window /api/v1/calendar will expand, in days.
    'calendar_max_days' => (int) env('NOTEIT_CALENDAR_MAX_DAYS', 366),

    /*
    | Service-to-service API (/api/internal/v1), used by the noteit-services microservices.
    | Requests must send "Authorization: Bearer <token>". Leave empty to switch the internal API off.
    */
    'internal' => [
        'token' => env('NOTEIT_INTERNAL_TOKEN'),
        // Widest window the reminder producer may ask for in one call, in minutes.
        'max_reminder_window_minutes' => (int) env('NOTEIT_MAX_REMINDER_WINDOW', 24 * 60),
    ],

    /*
    | Notifications microservice. When set, the dashboard shows the user's reminder feed from it.
    | When unset or unreachable, the feed is simply empty (the app keeps working).
    */
    'notifier' => [
        'url' => env('NOTEIT_NOTIFIER_URL'),
        'timeout' => (float) env('NOTEIT_NOTIFIER_TIMEOUT', 2),
    ],

    // Personal access tokens (API clients) older than this many hours are pruned daily.
    'token_retention_hours' => (int) env('NOTEIT_TOKEN_RETENTION_HOURS', 24 * 30),

];
