<?php

namespace App\Http\Controllers\Api\V1;

use App\Contracts\Services\NotificationFeedInterface;
use App\DataTransferObjects\Notification;
use App\Http\Controllers\Controller;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class NotificationController extends Controller
{
    public function __construct(private readonly NotificationFeedInterface $feed) {}

    /**
     * GET /api/v1/notifications?limit=
     * The signed-in user's reminders from the notifications microservice.
     * meta.enabled is false when no service is configured; data is empty if it is unreachable.
     */
    public function index(Request $request): JsonResponse
    {
        $limit = min(max($request->integer('limit', 20), 1), 100);

        return response()->json([
            'data' => array_map(fn (Notification $n) => $n->toArray(), $this->feed->forUser($request->user()->id, $limit)),
            'meta' => ['enabled' => $this->feed->isEnabled()],
        ]);
    }
}
