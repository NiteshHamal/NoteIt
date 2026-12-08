<?php

namespace Tests\Unit;

use App\DataTransferObjects\Notification;
use App\DataTransferObjects\Reminder;
use Carbon\CarbonImmutable;
use PHPUnit\Framework\TestCase;

class DataTransferObjectTest extends TestCase
{
    public function test_reminder_key_is_stable_and_utc(): void
    {
        $at = CarbonImmutable::parse('2026-12-10T10:30:00+01:00')->utc();
        $reminder = new Reminder(3, Reminder::KIND_TODO, 42, 'Report', $at);

        $this->assertSame('todo:42:2026-12-10T09:30:00Z', $reminder->key());
        $this->assertSame($reminder->key(), (new Reminder(3, 'todo', 42, 'Renamed', $at))->key());
        $this->assertSame('2026-12-10T09:30:00+00:00', $reminder->toArray()['at']);
    }

    public function test_notification_from_array_rejects_incomplete_items(): void
    {
        $this->assertNull(Notification::fromArray(['id' => 'x']));
        $this->assertNull(Notification::fromArray(['id' => 'x', 'kind' => 'todo', 'ref_id' => ['nested'], 'title' => 't', 'at' => 'a', 'created_at' => 'c']));

        $n = Notification::fromArray(['id' => 'x', 'kind' => 'event', 'ref_id' => '9', 'title' => 'Lecture', 'at' => 'a', 'created_at' => 'c']);
        $this->assertSame(9, $n->refId);
        $this->assertSame('Lecture', $n->toArray()['title']);
    }
}
