<?php

namespace App\Http\Controllers\Web;

use App\Http\Controllers\Controller;
use Illuminate\View\View;

/**
 * Renders the client pages. They contain no data: each page's JavaScript loads it from /api/v1.
 */
class PageController extends Controller
{
    public function dashboard(): View
    {
        return view('dashboard.index');
    }

    public function notes(): View
    {
        return view('notes.index');
    }

    public function todos(): View
    {
        return view('todos.index');
    }

    public function calendar(): View
    {
        return view('calendar.index');
    }
}
