<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\Calendar\CalendarRangeRequest;
use App\Http\Resources\TodoResource;
use App\Services\ConflictService;
use App\Services\RecurrenceService;
use App\Support\Time;
use DateTimeInterface;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Validation\ValidationException;

class CalendarController extends Controller
{
    private const MAX_RANGE_DAYS = 366;

    /**
     * GET /api/v1/calendar?from=<ISO date-time>&to=<ISO date-time>
     *
     * Returns, for the requested window:
     *  - events:    every occurrence (recurring events are expanded by RecurrenceService)
     *  - todos:     to-dos whose due date falls in the window
     *  - conflicts: pairs of overlapping occurrences (found by ConflictService)
     */
    public function __invoke(CalendarRangeRequest $request, RecurrenceService $recurrence, ConflictService $clashes): JsonResponse
    {
        $from = Time::toUtc($request->validated('from'));
        $to = Time::toUtc($request->validated('to'));

        if ($to->getTimestamp() - $from->getTimestamp() > self::MAX_RANGE_DAYS * 86400) {
            throw ValidationException::withMessages([
                'to' => ['The date range may not be longer than '.self::MAX_RANGE_DAYS.' days.'],
            ]);
        }

        // Pre-filter in SQL: a stored event can matter if it overlaps the window itself,
        // or if it is a recurring series that is still running at the start of the window.
        $events = $request->user()->events()
            ->where('starts_at', '<', $to)
            ->where(function (Builder $q) use ($from) {
                $q->where('ends_at', '>', $from)
                    ->orWhere(function (Builder $q) use ($from) {
                        $q->where('recurrence', '!=', 'none')
                            ->where(function (Builder $q) use ($from) {
                                $q->whereNull('recurrence_until')
                                    ->orWhere('recurrence_until', '>=', $from->toDateString());
                            });
                    });
            })
            ->get();

        $occurrences = [];

        foreach ($events as $event) {
            $expanded = $recurrence->expand(
                $event->starts_at,
                $event->ends_at,
                $event->recurrence,
                $event->recurrence_interval,
                $event->recurrence_until,
                $from,
                $to,
            );

            foreach ($expanded as $occurrence) {
                $occurrences[] = [
                    'event_id' => $event->id,
                    'title' => $event->title,
                    'start' => $occurrence['start'],
                    'end' => $occurrence['end'],
                    'is_recurring' => $event->isRecurring(),
                ];
            }
        }

        usort($occurrences, fn (array $a, array $b) => $a['start'] <=> $b['start']);

        $todos = $request->user()->todos()
            ->whereNotNull('due_at')
            ->where('due_at', '>=', $from)
            ->where('due_at', '<', $to)
            ->orderBy('due_at')
            ->get();

        return response()->json([
            'data' => [
                'events' => array_map($this->formatOccurrence(...), $occurrences),
                'todos' => TodoResource::collection($todos)->resolve($request),
                'conflicts' => array_map(fn (array $pair) => [
                    'first' => $this->formatOccurrence($pair['first']),
                    'second' => $this->formatOccurrence($pair['second']),
                ], $clashes->findConflicts($occurrences)),
            ],
            'meta' => [
                'from' => $from->toIso8601String(),
                'to' => $to->toIso8601String(),
            ],
        ]);
    }

    /**
     * @param  array{event_id: int, title: string, start: DateTimeInterface, end: DateTimeInterface, is_recurring: bool}  $occurrence
     * @return array<string, mixed>
     */
    private function formatOccurrence(array $occurrence): array
    {
        return [
            'event_id' => $occurrence['event_id'],
            'title' => $occurrence['title'],
            'start' => $occurrence['start']->format(DATE_ATOM),
            'end' => $occurrence['end']->format(DATE_ATOM),
            'is_recurring' => $occurrence['is_recurring'],
        ];
    }
}
