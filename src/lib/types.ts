/** Shapes returned by the NoteIt API (noteit-services, /api/v1). Dates are ISO 8601 strings. */

export interface User {
    id: number;
    name: string;
    email: string;
}

export interface Note {
    id: number;
    title: string;
    icon: string | null;
    /** Colour band above the page title (a name from lib/pageStyle COVERS), or null. */
    cover: string | null;
    parent_id: number | null;
    /** Order among its sibling pages. */
    position: number;
    body: string | null;
    body_html: string;
    is_pinned: boolean;
    tags?: string[];
    created_at: string;
    updated_at: string;
}

export type Priority = 'low' | 'medium' | 'high';

export interface Todo {
    id: number;
    title: string;
    description: string | null;
    due_at: string | null;
    priority: Priority;
    is_done: boolean;
    is_overdue: boolean;
    completed_at: string | null;
    created_at: string;
    updated_at: string;
}

export type Recurrence = 'none' | 'daily' | 'weekly' | 'monthly';

export interface CalendarEvent {
    id: number;
    title: string;
    description: string | null;
    /** A palette name, or null for one chosen from the id. */
    color: string | null;
    starts_at: string;
    ends_at: string;
    /** Midnight to midnight (end exclusive); may cover several days. */
    all_day: boolean;
    location: string | null;
    /** Minutes before the start to remind; null for none. */
    reminder_minutes: number | null;
    recurrence: Recurrence;
    recurrence_interval: number;
    recurrence_until: string | null;
    created_at: string;
    updated_at: string;
}

/** One occurrence of an event in a calendar window (recurring events are expanded by the server). */
export interface Occurrence {
    event_id: number;
    title: string;
    start: string;
    end: string;
    is_recurring: boolean;
    color?: string | null;
    all_day?: boolean;
    location?: string | null;
    reminder_minutes?: number | null;
}

export interface Conflict {
    first: Occurrence;
    second: Occurrence;
}

export interface CalendarWindow {
    events: Occurrence[];
    todos: Todo[];
    conflicts: Conflict[];
}

export interface SearchResults {
    notes: Note[];
    todos: Todo[];
    events: CalendarEvent[];
}

export interface Item<T> {
    data: T;
}

export interface Page<T> {
    data: T[];
    meta: { total: number; current_page?: number; last_page?: number; per_page?: number };
}
