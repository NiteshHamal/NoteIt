/**
 * NoteIt client: shared helpers for every page, as plain ES modules (no build step).
 * Page scripts import what they need from here:
 *   import { api, esc, toast } from './noteit.js';
 *
 *   lib/api.js         fetch wrapper for /api/v1
 *   lib/format.js      escaping, dates and times, colours
 *   lib/ui.js          toast, delete-with-Undo, debounce, sidebar
 *   lib/shortcuts.js   keyboard shortcut registry and the "?" sheet
 *   lib/theme.js       light / dark / system
 *   lib/connection.js  service worker, offline banner, logout cleanup
 */
import './lib/theme.js';

export { api, ApiError, qs } from './lib/api.js';
export { esc, pad, dayKey, toLocalInput, fromLocalInput, fmtTime, fmtDay, fmtDateTime, fmtRelative, dayLabel, colorFor, priorityPill } from './lib/format.js';
export { toast, undoable, debounce } from './lib/ui.js';
export { shortcut, showShortcuts } from './lib/shortcuts.js';
export { setOffline } from './lib/connection.js';
