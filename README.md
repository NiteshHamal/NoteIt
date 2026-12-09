# NoteIt

Notes, to-dos and a calendar in one place. This repo is the web client: a React + TypeScript app built with Vite.
The API is a separate Laravel service: [noteit-services](https://github.com/NiteshHamal/noteit-services).

## Run it

Needs Node 22.22+ (or 24+) and the API running on http://localhost:8001 (see noteit-services).

```bash
npm install
npm run dev          # http://localhost:5180
```

The dev server forwards `/api` and `/sanctum` to the API, so the browser sees a single origin. To use a different
API address, set `NOTEIT_API=http://host:port` before `npm run dev`.

| Command | |
|---|---|
| `npm run dev` | Dev server with hot reload |
| `npm run build` | Type check, then a production build in `dist/` |
| `npm run preview` | Serve the production build (with the same `/api` forwarding) |
| `npm run typecheck` / `npm run lint` / `npm test` | TypeScript, ESLint, Vitest |

## Signing in

The app uses Laravel Sanctum's cookie sign-in for single-page apps. It never stores a token.

1. `GET /sanctum/csrf-cookie` sets the `XSRF-TOKEN` cookie.
2. `POST /api/v1/auth/login` (or `/register`) starts the session.
3. Every later request sends the session cookie, and the `XSRF-TOKEN` value comes back as the `X-XSRF-TOKEN` header (`src/lib/api.ts`).

A `401` from the API sends you back to the sign-in page.

## What's inside

- **Dashboard**: greeting, counts, recently edited pages, the next 7 days (with clashes) and a quick to-do list.
- **Notes**: a Notion-style page tree with sub-pages, pins, tags, emoji icons and search. A block editor with a `/` menu, Markdown shortcuts and drag to reorder. Pages save as you type.
- **To-dos**: a table you edit in place, a board grouped by priority (drag to re-prioritise), a side panel for details, filters and search.
- **Calendar**: month, week and list views, repeating events, clash warnings, and drag to move or resize, with Undo.
- **Everywhere**:
  - ⌘K / Ctrl K search and commands.
  - Keyboard shortcuts: press `?` to list them.
  - Light, dark or system theme.
  - Undo instead of "Are you sure?".
  - Loading placeholders.
  - Works offline from saved copies, and can be installed as an app.
  - Accessible: WCAG AA contrast, keyboard focus, labelled controls.

## Layout

```
src/
  main.tsx, App.tsx      providers and routes (react-router)
  context/               signed-in user (AuthContext), toasts / Undo / palette (UiContext)
  components/            app and guest layouts, ⌘K palette, shortcut sheet, dialog, popover
  pages/                 Dashboard, Notes, Todos, Calendar (+ EventDialog), Login, Register
  lib/                   API client, types, date formatting, shortcuts, theme, offline state
  editor/                the block editor: framework-free DOM code that Notes mounts in a ref
  styles/noteit.css      all styles (light and dark themes as CSS variables)
public/sw.js             service worker (production builds only)
```

## Deploying

`npm run build` produces static files in `dist/`.

- Serve them with any web server. Send unknown paths to `index.html`, so links such as `/notes/12` work.
- Forward `/api` and `/sanctum` to the Laravel service on the same domain.
- On the API, list the site's host in `SANCTUM_STATEFUL_DOMAINS` and its origin in `FRONTEND_URL`.
