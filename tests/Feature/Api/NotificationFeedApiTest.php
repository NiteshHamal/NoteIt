<?php

namespace Tests\Feature\Api;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Http;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/** GET /api/v1/notifications reads from the notifications microservice and never fails the page. */
class NotificationFeedApiTest extends TestCase
{
    use RefreshDatabase;

    private User $user;

    protected function setUp(): void
    {
        parent::setUp();

        $this->user = User::factory()->create();
        Sanctum::actingAs($this->user);
        config(['noteit.notifier.url' => 'http://notifier.test', 'noteit.internal.token' => 'internal-secret']);
    }

    public function test_feed_is_disabled_when_no_service_is_configured(): void
    {
        config(['noteit.notifier.url' => null]);

        $this->getJson('/api/v1/notifications')
            ->assertOk()
            ->assertJsonPath('meta.enabled', false)
            ->assertJsonCount(0, 'data');
    }

    public function test_feed_is_read_from_the_service_for_the_signed_in_user(): void
    {
        Http::fake(['notifier.test/notifications*' => Http::response(['data' => [
            ['id' => 'n1', 'kind' => 'todo', 'ref_id' => 7, 'title' => 'Submit report', 'at' => '2026-12-10T09:30:00Z', 'created_at' => '2026-12-10T09:00:00Z'],
            ['id' => 'broken'], // malformed entries are dropped
        ]])]);

        $this->getJson('/api/v1/notifications?limit=5')
            ->assertOk()
            ->assertJsonPath('meta.enabled', true)
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.title', 'Submit report')
            ->assertJsonPath('data.0.ref_id', 7);

        Http::assertSent(fn ($request) => $request->hasHeader('Authorization', 'Bearer internal-secret')
            && str_contains($request->url(), 'user_id='.$this->user->id)
            && str_contains($request->url(), 'limit=5'));
    }

    public function test_feed_falls_back_to_empty_when_the_service_fails(): void
    {
        Http::fake(['notifier.test/*' => Http::response('oops', 500)]);
        $this->getJson('/api/v1/notifications')->assertOk()->assertJsonCount(0, 'data');

        Http::fake(['notifier.test/*' => fn () => throw new ConnectionException('down')]);
        $this->getJson('/api/v1/notifications')->assertOk()->assertJsonCount(0, 'data');
    }

    public function test_feed_requires_sign_in(): void
    {
        $this->app['auth']->forgetGuards();

        $this->getJson('/api/v1/notifications')->assertUnauthorized();
    }
}
