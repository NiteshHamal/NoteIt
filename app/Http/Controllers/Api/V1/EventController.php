<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\Event\EventStoreRequest;
use App\Http\Requests\Event\EventUpdateRequest;
use App\Http\Resources\EventResource;
use App\Support\Time;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Validation\ValidationException;

class EventController extends Controller
{
    /**
     * GET /api/v1/events  - the stored events (one row per series). Use /calendar for expanded occurrences.
     */
    public function index(Request $request): AnonymousResourceCollection
    {
        $perPage = min(max($request->integer('per_page', 50), 1), 100);

        return EventResource::collection(
            $request->user()->events()->orderBy('starts_at')->paginate($perPage)
        );
    }

    /**
     * POST /api/v1/events  ->  201
     */
    public function store(EventStoreRequest $request): JsonResponse
    {
        $data = $request->validated();
        $recurrence = $data['recurrence'] ?? 'none';

        $event = $request->user()->events()->create([
            'title' => $data['title'],
            'description' => $data['description'] ?? null,
            'starts_at' => Time::toUtc($data['starts_at']),
            'ends_at' => Time::toUtc($data['ends_at']),
            'recurrence' => $recurrence,
            'recurrence_interval' => $recurrence === 'none' ? 1 : ($data['recurrence_interval'] ?? 1),
            'recurrence_until' => $recurrence === 'none' ? null : Time::toDate($data['recurrence_until'] ?? null),
        ]);

        return (new EventResource($event))->response()->setStatusCode(201);
    }

    /**
     * GET /api/v1/events/{id}
     */
    public function show(Request $request, string $id): EventResource
    {
        return new EventResource($request->user()->events()->findOrFail($id));
    }

    /**
     * PUT|PATCH /api/v1/events/{id}  - for a recurring event this changes the whole series.
     */
    public function update(EventUpdateRequest $request, string $id): EventResource
    {
        $event = $request->user()->events()->findOrFail($id);
        $data = $request->validated();

        if (array_key_exists('starts_at', $data)) {
            $data['starts_at'] = Time::toUtc($data['starts_at']);
        }
        if (array_key_exists('ends_at', $data)) {
            $data['ends_at'] = Time::toUtc($data['ends_at']);
        }
        if (array_key_exists('recurrence_until', $data)) {
            $data['recurrence_until'] = Time::toDate($data['recurrence_until']);
        }

        // A partial update can leave start and end inconsistent, so check the merged values.
        $starts = $data['starts_at'] ?? $event->starts_at;
        $ends = $data['ends_at'] ?? $event->ends_at;

        if ($ends <= $starts) {
            throw ValidationException::withMessages(['ends_at' => ['The end must be after the start.']]);
        }

        if (($data['recurrence'] ?? $event->recurrence) === 'none') {
            $data['recurrence_interval'] = 1;
            $data['recurrence_until'] = null;
        }

        $event->update($data);

        return new EventResource($event->fresh());
    }

    /**
     * DELETE /api/v1/events/{id}  ->  204
     */
    public function destroy(Request $request, string $id)
    {
        $request->user()->events()->findOrFail($id)->delete();

        return response()->noContent();
    }
}
