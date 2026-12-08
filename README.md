# NoteIt

An online **notes + to-do + calendar** service built for the *Cloud Computing Development* module (Leeds Beckett).

* **Service** – Laravel REST API under `/api/v1` (Sanctum auth, JSON, versioned)
* **Client** – Blade pages + plain JavaScript (`public/js`) that call the API – no build step.
  Notes work like Notion: a sidebar page tree with sub-pages, emoji icons, pinned pages, and a block editor
  (`public/js/editor.js`: `/` commands, Markdown shortcuts, drag to reorder, autosave). Pages are stored as Markdown.
* **Algorithms** – recurring-event expansion (`app/Services/RecurrenceService.php`) and calendar clash detection (`app/Services/ConflictService.php`)
* **Architecture** – thin controllers → services → repositories (interfaces bound in a service provider), immutable DTOs
* **Microservices** – reminders run in the separate `noteit-services` repo (nginx gateway, reminder scheduler, notifier)
  that talks to this app through a token-protected internal API and a message queue (RabbitMQ / Azure Service Bus)
* **Containers + CI/CD** – multi-stage Docker image (nginx + php-fpm, non-root), docker-compose stack, GitHub Actions
  (Pint, PHPUnit on MySQL 8.4, image smoke test, Trivy scan, push to GHCR)
* **Target cloud** – Azure App Service / Container Apps + managed MySQL

## Run it locally

Requirements: PHP 8.3+ (with `pdo_sqlite`), Composer.

```bash
composer install
cp .env.example .env
php artisan key:generate
touch database/database.sqlite          # local database (SQLite)
php artisan migrate --seed              # creates tables + demo user
php artisan serve                       # http://localhost:8000
```

Demo login: **demo@noteit.test** / **password**

Run the tests (they use an in-memory SQLite database, nothing is touched):

```bash
php artisan test
vendor/bin/pint --test                  # code style
```

To run them against MySQL like CI does, set the DB variables first, e.g.
`DB_CONNECTION=mysql DB_DATABASE=noteit_test DB_USERNAME=root php artisan test`.

Create a user or reset a password from the command line:

```bash
php artisan noteit:user someone@example.com --name="Someone"
```

`make help` lists shortcuts for all of the above.

## Run it with Docker

```bash
cp .env.docker.example .env.docker      # set APP_KEY (php artisan key:generate --show) and the passwords
docker compose --env-file .env.docker up -d --build
```

This starts three containers:

| Service | What it does |
|---|---|
| `app` | nginx + php-fpm under supervisord on port 8080, runs as `www-data`. Migrates on start (`RUN_MIGRATIONS`) and can seed the demo user (`SEED_DEMO_USER`). |
| `scheduler` | same image, runs `php artisan schedule:work` (prunes old API tokens and password resets every night) |
| `mysql` | MySQL 8.4 with a named volume |

Probes: `GET /up` (liveness: the app boots) and `GET /health` (readiness: database + cache, `503` when either fails).

## CI/CD

`.github/workflows/ci.yml` runs on every push and pull request:

1. **test** – PHP 8.3 and 8.4 against a MySQL 8.4 service: `pint --test`, then `php artisan test`.
2. **docker** – builds the image, starts it next to MySQL and checks migrations, `/up`, `/health`, a demo login and that the
   internal API is closed; scans the image with Trivy (report only); on `main` and `v*` tags pushes
   `ghcr.io/<owner>/noteit` tagged `sha-…`, the branch, the version and `latest`.

## Architecture

```
HTTP ─▶ Controller ─▶ Service ─▶ Repository (interface) ─▶ Eloquent model
          │            │                                 
          │            └─ RecurrenceService / ConflictService (pure algorithms)
          └─ FormRequest (validation) + Resource (JSON shape)
```

* **Controllers** only validate, call one service method and shape the response.
* **Services** (`app/Services`) hold the rules: page-tree cycles, completed-at handling, event end-after-start,
  calendar windows, reminders.
* **Repositories** (`app/Contracts/Repositories` → `app/Repositories/Eloquent`) are the only place that builds queries.
  `RepositoryServiceProvider` binds each interface, so a service can be tested or re-backed without touching it.
* **DTOs** (`app/DataTransferObjects`) are `readonly` value objects passed between layers:
  `Occurrence`, `CalendarWindow`, `Reminder`, `Notification`.

### Talking to the microservices

```
noteit-services                                        NoteIt (this repo)
┌──────────────┐  GET /api/internal/v1/reminders     ┌───────────────────────┐
│  scheduler   │ ─────────────────────────────────▶  │ ReminderService       │
└──────┬───────┘   Bearer NOTEIT_INTERNAL_TOKEN      └───────────────────────┘
       │ reminder.due (RabbitMQ / Service Bus)
┌──────▼───────┐  GET /notifications?user_id=…      ┌───────────────────────┐
│   notifier   │ ◀─────────────────────────────────  │ /api/v1/notifications │ ◀─ dashboard 🔔
└──────────────┘                                     └───────────────────────┘
```

* `/api/internal/v1/*` needs `Authorization: Bearer $NOTEIT_INTERNAL_TOKEN` (compared in constant time) and answers `404`
  when no token is configured, so it is off by default. The public gateway also refuses `/api/internal`.
* `/api/v1/notifications` proxies the notifier's feed for the signed-in user. If `NOTEIT_NOTIFIER_URL` is unset or the
  notifier is down it returns an empty list with `meta.enabled` telling the dashboard whether to show the section.

## Project layout

```
app/
  Console/Commands/          noteit:user (create a user / reset a password)
  Contracts/                 repository + notification-feed interfaces
  DataTransferObjects/       Occurrence, CalendarWindow, Reminder, Notification
  Http/Controllers/Api/V1/   service: Auth, Note, Todo, Event, Calendar, Notification, Health
  Http/Controllers/Internal/ service-to-service API (reminders for the microservices)
  Http/Controllers/Web/      client: session login + page controllers
  Http/Middleware/           AuthenticateInternalService (internal bearer token)
  Http/Requests/<Feature>/   validation (Form Requests)
  Http/Resources/            JSON shape of each model
  Models/                    User, Note, Tag, Todo, Event
  Providers/                 RepositoryServiceProvider (interface → implementation bindings)
  Repositories/Eloquent/     all database queries
  Services/                  business rules + RecurrenceService, ConflictService (the algorithms)
  Support/Time.php           everything is stored in UTC
config/noteit.php            limits, internal token, notifier URL
docker/                      nginx, php-fpm, supervisord, entrypoint for the image
resources/views/             Blade layouts + pages
public/js, public/css        client scripts and styles (served as-is)
routes/api.php               /api/v1 endpoints
routes/web.php               page routes
tests/Unit                   algorithm tests (no framework needed)
tests/Feature                API + page tests
```

## API summary (`/api/v1`)

| Method | Path | Purpose |
|---|---|---|
| GET | `/health` | public health probe (DB check); `/health` and `/up` at the site root are the container probes |
| POST | `/auth/register` | create account → `{user, token}` |
| POST | `/auth/login` | `{email, password}` → `{user, token}` |
| GET | `/auth/me` | current user |
| POST | `/auth/logout` | revoke the bearer token |
| GET/POST | `/notes` | list (`?search=&tag=&parent_id=&per_page=`, `parent_id=root` for top-level, `per_page` up to 500) / create (`title`, `body`, `icon`, `parent_id`, `is_pinned`, `tags`) |
| GET/PATCH/DELETE | `/notes/{id}` | read / update (a page can't be moved inside itself) / delete (sub-pages are deleted too) |
| GET/POST | `/todos` | list (`?status=all\|open\|done\|overdue`) / create |
| GET/PATCH/DELETE | `/todos/{id}` | read / update (e.g. `{"is_done": true}`) / delete |
| GET/POST | `/events` | stored events / create (supports `recurrence`, `recurrence_interval`, `recurrence_until`) |
| GET/PATCH/DELETE | `/events/{id}` | read / update series / delete |
| GET | `/calendar?from=&to=` | occurrences + due to-dos + clashes for a window (max 366 days) |
| GET | `/notifications?limit=` | the user's reminder feed from the notifier service (empty when it isn't configured) |

Internal (`/api/internal/v1`, service token, not for browsers):

| Method | Path | Purpose |
|---|---|---|
| GET | `/reminders?from=&to=` | every user's open to-dos due and event occurrences starting in the window (max 24 h), each with a stable `key` |

Authentication: send `Authorization: Bearer <token>` (Postman, curl) – or just use the website, which uses its session cookie.

Example:

```bash
curl -X POST http://localhost:8000/api/v1/auth/login \
  -H "Accept: application/json" -H "Content-Type: application/json" \
  -d '{"email":"demo@noteit.test","password":"password"}'

curl "http://localhost:8000/api/v1/calendar?from=2026-12-01T00:00:00Z&to=2027-01-01T00:00:00Z" \
  -H "Accept: application/json" -H "Authorization: Bearer <token>"
```

## Notes

* All date-times are stored and returned in **UTC** (ISO 8601); the browser converts to local time.
* Editing a recurring event changes the whole series (no per-occurrence exceptions).
* Recurrence arithmetic is done in UTC, so a daily event keeps its UTC time when clocks change.
