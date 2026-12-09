/** Theme: system → light → dark. index.html applies the saved choice before the first paint. */
import { useSyncExternalStore } from 'react';

export type ThemeChoice = 'system' | 'light' | 'dark';

const KEY = 'noteit.theme';
const ORDER: ThemeChoice[] = ['system', 'light', 'dark'];
export const THEME_CHOICES = ORDER;

export const THEME_LABELS: Record<ThemeChoice, string> = {
    system: 'Theme: system',
    light: 'Theme: light',
    dark: 'Theme: dark',
};

const darkQuery = window.matchMedia('(prefers-color-scheme: dark)');
const listeners = new Set<() => void>();

function read(): ThemeChoice {
    try {
        const saved = localStorage.getItem(KEY) as ThemeChoice | null;
        return saved && ORDER.includes(saved) ? saved : 'system';
    } catch {
        return 'system';
    }
}

let choice = read();

function apply(): void {
    const dark = choice === 'dark' || (choice === 'system' && darkQuery.matches);
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
}

export function cycleTheme(): void {
    setTheme(ORDER[(ORDER.indexOf(choice) + 1) % ORDER.length]);
}

export function setTheme(next: ThemeChoice): void {
    choice = next;
    try {
        localStorage.setItem(KEY, choice);
    } catch {
        /* private mode: applies to this tab only */
    }
    apply();
    listeners.forEach((listener) => listener());
}

darkQuery.addEventListener('change', apply);
apply();

export function useTheme(): ThemeChoice {
    return useSyncExternalStore((listener) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
    }, () => choice);
}
