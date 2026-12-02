<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\Todo\TodoStoreRequest;
use App\Http\Requests\Todo\TodoUpdateRequest;
use App\Http\Resources\TodoResource;
use App\Models\Todo;
use App\Support\Time;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;

class TodoController extends Controller
{
    /**
     * GET /api/v1/todos?status=all|open|done|overdue&per_page=
     * Open items first, soonest due date first, items without a due date last.
     */
    public function index(Request $request): AnonymousResourceCollection
    {
        $perPage = min(max($request->integer('per_page', 50), 1), 500); // the to-do page loads everything and filters in the browser

        $query = $request->user()->todos();

        match ($request->query('status', 'all')) {
            'open' => $query->open(),
            'done' => $query->done(),
            'overdue' => $query->overdue(),
            default => null,
        };

        $todos = $query
            ->orderBy('is_done')
            ->orderByRaw('due_at is null')
            ->orderBy('due_at')
            ->orderByDesc('id')
            ->paginate($perPage);

        return TodoResource::collection($todos);
    }

    /**
     * POST /api/v1/todos  ->  201
     */
    public function store(TodoStoreRequest $request): JsonResponse
    {
        $data = $request->validated();
        $isDone = (bool) ($data['is_done'] ?? false);

        $todo = $request->user()->todos()->create([
            'title' => $data['title'],
            'description' => $data['description'] ?? null,
            'due_at' => Time::toUtc($data['due_at'] ?? null),
            'priority' => $data['priority'] ?? 'medium',
            'is_done' => $isDone,
            'completed_at' => $isDone ? now() : null,
        ]);

        return (new TodoResource($todo))->response()->setStatusCode(201);
    }

    /**
     * GET /api/v1/todos/{id}
     */
    public function show(Request $request, string $id): TodoResource
    {
        return new TodoResource($request->user()->todos()->findOrFail($id));
    }

    /**
     * PUT|PATCH /api/v1/todos/{id}   e.g. PATCH {"is_done": true} ticks an item off
     */
    public function update(TodoUpdateRequest $request, string $id): TodoResource
    {
        $todo = $request->user()->todos()->findOrFail($id);
        $data = $request->validated();

        if (array_key_exists('due_at', $data)) {
            $data['due_at'] = Time::toUtc($data['due_at']);
        }

        // Only stamp completed_at when the done-state actually changes.
        if (array_key_exists('is_done', $data) && (bool) $data['is_done'] !== $todo->is_done) {
            $data['completed_at'] = $data['is_done'] ? now() : null;
        }

        $todo->update($data);

        return new TodoResource($todo->fresh());
    }

    /**
     * DELETE /api/v1/todos/{id}  ->  204
     */
    public function destroy(Request $request, string $id)
    {
        $request->user()->todos()->findOrFail($id)->delete();

        return response()->noContent();
    }
}
