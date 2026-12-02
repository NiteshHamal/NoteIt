<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\Note\NoteStoreRequest;
use App\Http\Requests\Note\NoteUpdateRequest;
use App\Http\Resources\NoteResource;
use App\Models\Note;
use App\Models\Tag;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class NoteController extends Controller
{
    /** Columns a client may set directly. */
    private const FIELDS = ['title', 'icon', 'parent_id', 'body', 'is_pinned'];

    /**
     * GET /api/v1/notes?search=&tag=&parent_id=&per_page=
     * Pinned notes first, then most recently edited.
     * parent_id filters to the sub-pages of one page ("root" = top-level pages only).
     */
    public function index(Request $request): AnonymousResourceCollection
    {
        $perPage = min(max($request->integer('per_page', 20), 1), 500); // the page tree loads everything at once

        $notes = $request->user()->notes()
            ->with('tags')
            ->search($request->query('search'))
            ->withTag($request->query('tag'))
            ->when($request->filled('parent_id'), fn ($q) => $request->query('parent_id') === 'root'
                ? $q->whereNull('parent_id')
                : $q->where('parent_id', $request->integer('parent_id')))
            ->orderByDesc('is_pinned')
            ->orderByDesc('updated_at')
            ->paginate($perPage);

        return NoteResource::collection($notes);
    }

    /**
     * POST /api/v1/notes  ->  201
     */
    public function store(NoteStoreRequest $request): JsonResponse
    {
        $data = $request->validated();

        $note = DB::transaction(function () use ($request, $data) {
            $note = $request->user()->notes()->create(Arr::only($data, self::FIELDS));
            $this->syncTags($request->user(), $note, $data['tags'] ?? []);

            return $note;
        });

        return (new NoteResource($note->load('tags')))->response()->setStatusCode(201);
    }

    /**
     * GET /api/v1/notes/{id}   (404 if the note belongs to another user)
     */
    public function show(Request $request, string $id): NoteResource
    {
        return new NoteResource($request->user()->notes()->with('tags')->findOrFail($id));
    }

    /**
     * PUT|PATCH /api/v1/notes/{id}
     */
    public function update(NoteUpdateRequest $request, string $id): NoteResource
    {
        $note = $request->user()->notes()->findOrFail($id);
        $data = $request->validated();

        if (! empty($data['parent_id']) && $note->isSelfOrAncestorOf((int) $data['parent_id'])) {
            throw ValidationException::withMessages(['parent_id' => 'A page cannot be moved inside itself or one of its sub-pages.']);
        }

        DB::transaction(function () use ($request, $note, $data) {
            $note->update(Arr::only($data, self::FIELDS));

            if (array_key_exists('tags', $data)) {
                $this->syncTags($request->user(), $note, $data['tags']);
            }
        });

        return new NoteResource($note->fresh('tags'));
    }

    /**
     * DELETE /api/v1/notes/{id}  ->  204
     */
    public function destroy(Request $request, string $id)
    {
        $request->user()->notes()->findOrFail($id)->delete();

        return response()->noContent();
    }

    /**
     * Tags are per user and case-insensitive: names are trimmed, lower-cased and de-duplicated.
     *
     * @param  list<string>  $names
     */
    private function syncTags(User $user, Note $note, array $names): void
    {
        $tagIds = collect($names)
            ->map(fn (string $name) => mb_strtolower(trim($name)))
            ->filter()
            ->unique()
            ->map(fn (string $name) => Tag::firstOrCreate(['user_id' => $user->id, 'name' => $name])->id)
            ->values()
            ->all();

        $note->tags()->sync($tagIds);
    }
}
