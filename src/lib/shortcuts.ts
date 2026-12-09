/**
 * Keyboard shortcuts: one registry for the whole app, plus the "?" sheet that lists them.
 *   useShortcuts([{ keys: 'n', label: 'New page', run: () => … }])      single key
 *   { keys: 'g n', label: 'Go to Notes', run }                          g, then n (within a second)
 *   { keys: '⌘ B', label: 'Bold', run: null, group: 'Editor' }          listed in the sheet only (handled elsewhere)
 * Single keys are ignored while typing in a field and while a dialog is open.
 */
import { useEffect, useRef, useSyncExternalStore } from 'react';

export interface Shortcut {
    keys: string;
    label: string;
    run: ((event: KeyboardEvent) => void) | null;
    group?: string;
}

let registry: Shortcut[] = [];
const listeners = new Set<() => void>();

function add(list: Shortcut[]) {
    registry = [...registry, ...list];
    listeners.forEach((l) => l());
}

function remove(list: Shortcut[]) {
    registry = registry.filter((s) => !list.includes(s));
    listeners.forEach((l) => l());
}

export function useShortcutList(): Shortcut[] {
    return useSyncExternalStore((listener) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
    }, () => registry);
}

/** Register shortcuts while the calling component is mounted. The latest `run` functions are always used. */
export function useShortcuts(defs: Shortcut[]): void {
    const latest = useRef(defs);
    useEffect(() => {
        latest.current = defs;
    });
    const signature = defs.map((d) => [d.keys, d.label, d.group, d.run ? 1 : 0].join('\u0001')).join('\n');

    useEffect(() => {
        const entries: Shortcut[] = latest.current.map((d, i) => ({
            ...d,
            group: d.group ?? 'This page',
            run: d.run ? (event: KeyboardEvent) => latest.current[i]?.run?.(event) : null,
        }));
        add(entries);
        return () => remove(entries);
    }, [signature]);
}

let gPressedAt = 0;

/** The one keydown listener that runs registered shortcuts. Installed by the app layout. */
export function handleShortcutKey(event: KeyboardEvent): void {
    if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
    const target = event.target as HTMLElement | null;
    if (target?.closest?.('input, textarea, select, [contenteditable="true"], [contenteditable=""]')) return;
    if (document.querySelector('dialog[open]')) return;

    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    let combo = event.key === '?' ? '?' : key;
    if (gPressedAt && Date.now() - gPressedAt < 1000) {
        combo = 'g ' + key;
        gPressedAt = 0;
    } else if (key === 'g' && registry.some((s) => s.keys.startsWith('g '))) {
        gPressedAt = Date.now();
        return;
    }

    const match = registry.find((s) => s.run && s.keys === combo);
    if (match?.run) {
        event.preventDefault();
        match.run(event);
    }
}

export const isMac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
