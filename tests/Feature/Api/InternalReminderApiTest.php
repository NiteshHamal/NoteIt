<?php

namespace Tests\Feature\Api;

use App\Models\Event;
use App\Models\Todo;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/** Service-to-service API used by the reminder producer in noteit-services. */
class InternalReminderApiTest extends TestCase
{
    use RefreshDatabase;

    private const TOKEN = 'test-internal-token-1234567890';

    private const WINDOW = '/api/internal/v1/reminders?from=2026-12-10T09:00:00Z&to=2026-12-10T10:00:00Z';

    protected function setUp(): void
    {
        parent::setUp();
        config(['noteit.internal.token' => self::TOKEN]);
    }

    public function test_internal_api_is_switched_off_without_a_token(): void
    {
        config(['noteit.internal.token' => null]);

        $this->withToken(self::TOKEN)->getJson(self::WINDOW)->assertNotFound();
    }

    public function test_a_wrong_or_missing_token_is_rejected(): void
    {
        $this->getJson(self::WINDOW)->assertUnauthorized();
        $this->withToken('wrong')->getJson(self::WINDOW)->assertUnauthorized();
    }

    public function test_user_tokens_do_not_open_the_internal_api(): void
    {
        $user = User::factory()->create();
        $token = $user->createToken('api')->plainTextToken;

        $this->withToken($token)->getJson(self::WINDOW)->assertUnauthorized();
    }

    public function test_it_lists_open_todos_and_event_starts_across_all_users(): void
    {
        [$alice, $bob] = User::factory()->count(2)->create();

        Todo::create(['user_id' => $alice->id, 'title' => 'Submit report', 'due_at' => '2026-12-10 09:30:00']);
        Todo::create(['user_id' => $alice->id, 'title' => 'Already done', 'due_at' => '2026-12-10 09:40:00', 'is_done' => true]);
        Todo::create(['user_id' => $bob->id, 'title' => 'Outside window', 'due_at' => '2026-12-10 11:00:00']);

        // Daily stand-up that started days ago: only today's 09:15 occurrence is in the window.
        Event::create(['user_id' => $bob->id, 'title' => 'Stand-up', 'starts_at' => '2026-12-01 09:15:00', 'ends_at' => '2026-12-01 09:30:00', 'recurrence' => 'daily', 'recurrence_interval' => 1]);
        // Started before the window and still running: not "coming up", so no reminder.
        Event::create(['user_id' => $bob->id, 'title' => 'Workshop', 'starts_at' => '2026-12-10 08:00:00', 'ends_at' => '2026-12-10 12:00:00']);

        $this->withToken(self::TOKEN)->getJson(self::WINDOW)
            ->assertOk()
            ->assertJsonCount(2, 'data')
            ->assertJsonPath('data.0.kind', 'event')
            ->assertJsonPath('data.0.title', 'Stand-up')
            ->assertJsonPath('data.0.user_id', $bob->id)
            ->assertJsonPath('data.0.at', '2026-12-10T09:15:00+00:00')
            ->assertJsonPath('data.1.kind', 'todo')
            ->assertJsonPath('data.1.title', 'Submit report')
            ->assertJsonPath('data.1.user_id', $alice->id)
            ->assertJsonPath('data.1.key', fn (string $key) => str_starts_with($key, 'todo:'));
    }

    public function test_window_must_be_valid_and_bounded(): void
    {
        $this->withToken(self::TOKEN)->getJson('/api/internal/v1/reminders?from=2026-12-10T10:00:00Z&to=2026-12-10T09:00:00Z')
            ->assertUnprocessable();

        $this->withToken(self::TOKEN)->getJson('/api/internal/v1/reminders?from=2026-12-01T00:00:00Z&to=2026-12-10T00:00:00Z')
            ->assertUnprocessable()
            ->assertJsonValidationErrors('to');
    }
}
