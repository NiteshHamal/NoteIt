<?php

use App\Http\Controllers\Api\V1\AuthController;
use App\Http\Controllers\Api\V1\CalendarController;
use App\Http\Controllers\Api\V1\EventController;
use App\Http\Controllers\Api\V1\HealthController;
use App\Http\Controllers\Api\V1\NoteController;
use App\Http\Controllers\Api\V1\NotificationController;
use App\Http\Controllers\Api\V1\SearchController;
use App\Http\Controllers\Api\V1\TodoController;
use App\Http\Controllers\Internal\V1\ReminderController;
use App\Http\Middleware\AuthenticateInternalService;
use Illuminate\Support\Facades\Route;

/*
|--------------------------------------------------------------------------
| NoteIt service API  (base path: /api/v1)
|--------------------------------------------------------------------------
| Public:  health check, register, login
| Private: everything else, via Sanctum (bearer token OR session cookie)
*/

Route::pattern('note', '[0-9]+');
Route::pattern('todo', '[0-9]+');
Route::pattern('event', '[0-9]+');

Route::prefix('v1')->group(function () {

    Route::get('health', HealthController::class);

    Route::prefix('auth')->group(function () {
        Route::post('register', [AuthController::class, 'register'])->middleware('throttle:10,1');
        Route::post('login', [AuthController::class, 'login'])->middleware('throttle:10,1');

        Route::middleware('auth:sanctum')->group(function () {
            Route::get('me', [AuthController::class, 'me']);
            Route::post('logout', [AuthController::class, 'logout']);
        });
    });

    Route::middleware('auth:sanctum')->group(function () {
        Route::apiResource('notes', NoteController::class);
        Route::apiResource('todos', TodoController::class);
        Route::apiResource('events', EventController::class);

        // Expanded calendar view: recurring events -> occurrences, plus due to-dos and clashes
        Route::get('calendar', CalendarController::class);

        // Quick search over pages, to-dos and events (the ⌘K box)
        Route::get('search', SearchController::class);

        // Reminder feed from the notifications microservice (empty when it is not configured)
        Route::get('notifications', NotificationController::class.'@index');
    });
});

/*
|--------------------------------------------------------------------------
| Internal service API  (base path: /api/internal/v1)
|--------------------------------------------------------------------------
| Called by the noteit-services microservices with NOTEIT_INTERNAL_TOKEN.
| Never expose these routes to browsers.
*/

Route::prefix('internal/v1')
    ->middleware([AuthenticateInternalService::class, 'throttle:120,1'])
    ->group(function () {
        Route::get('reminders', [ReminderController::class, 'index']);
    });
