<?php

namespace App\DataTransferObjects;

/**
 * One entry of a user's reminder feed, as returned by the notifications microservice.
 */
final readonly class Notification
{
    public function __construct(
        public string $id,
        public string $kind,
        public int $refId,
        public string $title,
        public string $at,
        public string $createdAt,
    ) {}

    /**
     * Build from the service's JSON, or return null for an entry that does not have the expected shape.
     *
     * @param  array<string, mixed>  $item
     */
    public static function fromArray(array $item): ?self
    {
        foreach (['id', 'kind', 'ref_id', 'title', 'at', 'created_at'] as $field) {
            if (! isset($item[$field]) || ! is_scalar($item[$field])) {
                return null;
            }
        }

        return new self((string) $item['id'], (string) $item['kind'], (int) $item['ref_id'], (string) $item['title'], (string) $item['at'], (string) $item['created_at']);
    }

    /** @return array{id: string, kind: string, ref_id: int, title: string, at: string, created_at: string} */
    public function toArray(): array
    {
        return [
            'id' => $this->id,
            'kind' => $this->kind,
            'ref_id' => $this->refId,
            'title' => $this->title,
            'at' => $this->at,
            'created_at' => $this->createdAt,
        ];
    }
}
