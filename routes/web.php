<?php

use App\Http\Controllers\Web\AuthController;
use App\Http\Controllers\Web\PageController;
use Illuminate\Support\Facades\Route;

/*
|--------------------------------------------------------------------------
| NoteIt web client (Blade pages)
|--------------------------------------------------------------------------
| These routes only render pages and handle the session login.
| All data is loaded from the /api/v1 service by JavaScript.
*/

Route::redirect('/', '/dashboard');

Route::middleware('guest')->group(function () {
    Route::get('login', [AuthController::class, 'showLogin'])->name('login');
    Route::post('login', [AuthController::class, 'login'])->middleware('throttle:10,1');
    Route::get('register', [AuthController::class, 'showRegister'])->name('register');
    Route::post('register', [AuthController::class, 'register'])->middleware('throttle:10,1');
});

Route::middleware('auth')->group(function () {
    Route::post('logout', [AuthController::class, 'logout'])->name('logout');

    Route::get('dashboard', [PageController::class, 'dashboard'])->name('dashboard');
    Route::get('notes', [PageController::class, 'notes'])->name('notes');
    Route::get('todos', [PageController::class, 'todos'])->name('todos');
    Route::get('calendar', [PageController::class, 'calendar'])->name('calendar');
});
