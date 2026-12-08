<?php

namespace App\Services;

use App\Contracts\Repositories\TodoRepositoryInterface;
use App\DataTransferObjects\Occurrence;
use App\DataTransferObjects\Reminder;
use Carbon\CarbonImmutable;
use Illuminate\Validation\ValidationException;

/**
 * What is due across all users in a time window: open to-dos falling due and event occurrences
 * starting. The reminder producer microservice polls this through the internal API.
 */
class ReminderService
{
    public function __construct(
        private readonly TodoRepositoryInterface $todos,
        private readonly CalendarService $calendar,
    ) {}

    /** @return list<Reminder> in time order */
    public function dueBetween(CarbonImmutable $from, CarbonImmutable $to): array
    {
        $maxMinutes = (int) config('noteit.internal.max_reminder_window_minutes', 1440);

        if ($to <= $from || $from->diffInMinutes($to) > $maxMinutes) {
            throw ValidationException::withMessages(['to' => ["The window must be after 'from' and at most {$maxMinutes} minutes long."]]);
        }

        $reminders = [];

        foreach ($this->todos->openDueBetween($from, $to) as $todo) {
            $reminders[] = new Reminder($todo->user_id, Reminder::KIND_TODO, $todo->id, $todo->title, CarbonImmutable::instance($todo->due_at)->utc());
        }

        foreach ($this->calendar->occurrences(null, $from, $to) as $occurrence) {
            // Only occurrences that *start* in the window (one already running is not "coming up").
            if ($occurrence->start >= $from) {
                $reminders[] = $this->fromOccurrence($occurrence);
            }
        }

        usort($reminders, fn (Reminder $a, Reminder $b) => [$a->at, $a->key()] <=> [$b->at, $b->key()]);

        return $reminders;
    }

    private function fromOccurrence(Occurrence $occurrence): Reminder
    {
        return new Reminder($occurrence->userId, Reminder::KIND_EVENT, $occurrence->eventId, $occurrence->title, $occurrence->start);
    }
}
