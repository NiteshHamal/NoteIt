<?php

namespace App\Contracts\Services;

use App\DataTransferObjects\Notification;

/**
 * A user's reminder feed. The implementation talks to the notifications microservice;
 * it must never throw - when the feed is unavailable it returns an empty list.
 */
interface NotificationFeedInterface
{
    /** @return list<Notification> */
    public function forUser(int $userId, int $limit = 20): array;

    /** Whether a feed is configured at all (the dashboard hides the section when it is not). */
    public function isEnabled(): bool;
}
