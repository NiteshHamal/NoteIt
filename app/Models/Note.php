<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Note extends Model
{
    use HasFactory;

    protected $guarded = ['id'];

    /** Mirror the column default so a freshly created note reports false, not null. */
    protected $attributes = [
        'is_pinned' => false,
    ];

    protected function casts(): array
    {
        return [
            'is_pinned' => 'boolean',
        ];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    /** The page this note sits inside (null = top-level page). */
    public function parent(): BelongsTo
    {
        return $this->belongsTo(Note::class, 'parent_id');
    }

    /** Sub-pages. */
    public function children(): HasMany
    {
        return $this->hasMany(Note::class, 'parent_id');
    }

    /**
     * True when $candidateId is this note or one of its descendants,
     * i.e. moving this note under $candidateId would create a cycle.
     */
    public function isSelfOrAncestorOf(int $candidateId): bool
    {
        $id = $candidateId;
        $seen = [];

        while ($id !== null && ! isset($seen[$id])) {
            if ($id === $this->id) {
                return true;
            }
            $seen[$id] = true;
            $parentId = self::whereKey($id)->value('parent_id');
            $id = $parentId === null ? null : (int) $parentId;
        }

        return false;
    }

    public function tags(): BelongsToMany
    {
        return $this->belongsToMany(Tag::class);
    }

    /**
     * Free-text search over title and body.
     */
    public function scopeSearch(Builder $query, ?string $term): Builder
    {
        if ($term === null || trim($term) === '') {
            return $query;
        }

        $like = '%'.addcslashes(trim($term), '%_\\').'%';

        return $query->where(function (Builder $q) use ($like) {
            $q->where('title', 'like', $like)->orWhere('body', 'like', $like);
        });
    }

    public function scopeWithTag(Builder $query, ?string $tag): Builder
    {
        if ($tag === null || trim($tag) === '') {
            return $query;
        }

        return $query->whereHas('tags', fn (Builder $q) => $q->where('name', mb_strtolower(trim($tag))));
    }
}
