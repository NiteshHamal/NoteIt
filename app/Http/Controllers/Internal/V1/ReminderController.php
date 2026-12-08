<?php

namespace App\Http\Controllers\Internal\V1;

use App\DataTransferObjects\Reminder;
use App\Http\Controllers\Controller;
use App\Services\ReminderService;
use App\Support\Time;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class ReminderController extends Controller
{
    public function __construct(private readonly ReminderService $reminders) {}

    /**
     * GET /api/internal/v1/reminders?from=<ISO>&to=<ISO>
     * Everything due across all users in the window (open to-dos and event starts).
     */
    public function index(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'from' => ['required', 'date'],
            'to' => ['required', 'date', 'after:from'],
        ]);

        $reminders = $this->reminders->dueBetween(Time::toUtc($validated['from']), Time::toUtc($validated['to']));

        return response()->json([
            'data' => array_map(fn (Reminder $r) => $r->toArray(), $reminders),
            'meta' => ['from' => Time::toUtc($validated['from'])->toIso8601String(), 'to' => Time::toUtc($validated['to'])->toIso8601String()],
        ]);
    }
}
