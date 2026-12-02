# NoteIt

An online **notes + to-do + calendar** service built for the *Cloud Computing Development* module (Leeds Beckett).

* **Service** – Laravel REST API under `/api/v1` (Sanctum auth, JSON, versioned)
* **Client** – Blade pages + plain JavaScript (`public/js`) that call the API – no build step.
  Notes work like Notion: a sidebar page tree with sub-pages, emoji icons, pinned pages, and a block editor
  (`public/js/editor.js`: `/` commands, Markdown shortcuts, drag to reorder, autosave). Pages are stored as Markdown.
* **Algorithms** – recurring-event expansion (`app/Services/RecurrenceService.php`) and calendar clash detection (`app/Services/ConflictService.php`)
* **Target cloud** – Azure App Service (PHP, Linux) + managed MySQL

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
```

## Project layout

```
app/
  Http/Controllers/Api/V1/   service: Auth, Note, Todo, Event, Calendar, Health
  Http/Controllers/Web/      client: session login + page controllers
  Http/Requests/<Feature>/   validation (Form Requests)
  Http/Resources/            JSON shape of each model
  Models/                    User, Note, Tag, Todo, Event
  Services/                  RecurrenceService, ConflictService  (the algorithms)
  Support/Time.php           everything is stored in UTC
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
| GET | `/health` | public health probe (DB check) |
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
