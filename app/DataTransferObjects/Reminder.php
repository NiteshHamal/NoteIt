<?php

namespace App\DataTransferObjects;

use Carbon\CarbonImmutable;

/**
 * Something a user should be reminded about: a to-do falling due or an event starting.
 * The key is stable, so consumers can de-duplicate repeated deliveries.
 */
final readonly class Reminder
{
    public const KIND_TODO = 'todo';

    public const KIND_EVENT = 'event';

    public function __construct(
        public int $userId,
        public string $kind,
        public int $refId,
        public string $title,
        public CarbonImmutable $at,
    ) {}

    public function key(): string
    {
        return "{$this->kind}:{$this->refId}:{$this->at->format('Y-m-d\TH:i:s\Z')}";
    }

    /** @return array{key: string, user_id: int, kind: string, ref_id: int, title: string, at: string} */
    public function toArray(): array
    {
        return [
            'key' => $this->key(),
            'user_id' => $this->userId,
            'kind' => $this->kind,
            'ref_id' => $this->refId,
            'title' => $this->title,
            'at' => $this->at->format(DATE_ATOM),
        ];
    }
}
