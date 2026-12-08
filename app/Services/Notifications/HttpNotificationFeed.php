<?php

namespace App\Services\Notifications;

use App\Contracts\Services\NotificationFeedInterface;
use App\DataTransferObjects\Notification;
use Illuminate\Http\Client\Factory as HttpFactory;
use Throwable;

/**
 * Reads a user's reminder feed from the notifications microservice (noteit-services).
 * Short timeout and no exceptions: if the service is slow or down, the dashboard just shows nothing.
 */
class HttpNotificationFeed implements NotificationFeedInterface
{
    public function __construct(
        private readonly HttpFactory $http,
        private readonly ?string $baseUrl,
        #[\SensitiveParameter] private readonly ?string $token,
        private readonly float $timeout = 2.0,
    ) {}

    public function isEnabled(): bool
    {
        return filled($this->baseUrl) && filled($this->token);
    }

    public function forUser(int $userId, int $limit = 20): array
    {
        if (! $this->isEnabled()) {
            return [];
        }

        try {
            $response = $this->http
                ->baseUrl(rtrim((string) $this->baseUrl, '/'))
                ->withToken((string) $this->token)
                ->acceptJson()
                ->timeout($this->timeout)
                ->connectTimeout($this->timeout)
                ->get('/notifications', ['user_id' => $userId, 'limit' => $limit]);

            if (! $response->successful()) {
                return [];
            }

            $items = $response->json('data');

            return is_array($items)
                ? array_values(array_filter(array_map(fn ($item) => is_array($item) ? Notification::fromArray($item) : null, $items)))
                : [];
        } catch (Throwable $e) {
            report($e);

            return [];
        }
    }
}
