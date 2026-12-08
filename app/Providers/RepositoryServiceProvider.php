<?php

namespace App\Providers;

use App\Contracts\Repositories\EventRepositoryInterface;
use App\Contracts\Repositories\NoteRepositoryInterface;
use App\Contracts\Repositories\TodoRepositoryInterface;
use App\Contracts\Repositories\UserRepositoryInterface;
use App\Contracts\Services\NotificationFeedInterface;
use App\Repositories\Eloquent\EventRepository;
use App\Repositories\Eloquent\NoteRepository;
use App\Repositories\Eloquent\TodoRepository;
use App\Repositories\Eloquent\UserRepository;
use App\Services\Notifications\HttpNotificationFeed;
use Illuminate\Http\Client\Factory as HttpFactory;
use Illuminate\Support\ServiceProvider;

/**
 * Binds each contract to its implementation. This is the only place that knows
 * the repositories are Eloquent and the notification feed is an HTTP microservice.
 */
class RepositoryServiceProvider extends ServiceProvider
{
    /** @var array<class-string, class-string> */
    public array $bindings = [
        UserRepositoryInterface::class => UserRepository::class,
        NoteRepositoryInterface::class => NoteRepository::class,
        TodoRepositoryInterface::class => TodoRepository::class,
        EventRepositoryInterface::class => EventRepository::class,
    ];

    public function register(): void
    {
        $this->app->bind(NotificationFeedInterface::class, fn ($app) => new HttpNotificationFeed(
            $app->make(HttpFactory::class),
            $app['config']->get('noteit.notifier.url'),
            $app['config']->get('noteit.internal.token'),
            (float) $app['config']->get('noteit.notifier.timeout'),
        ));
    }
}
