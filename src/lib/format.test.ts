import { describe, expect, it } from 'vitest';
import { colorFor, countWords, readingMinutes, dayKey, dayLabel, fmtDue, fmtRelative, fmtShortTime, fmtTime, fromLocalInput, parseDayKey, toLocalInput } from './format';

describe('day keys', () => {
    it('formats and parses local calendar days', () => {
        const date = new Date(2026, 11, 4, 15, 30);
        expect(dayKey(date)).toBe('2026-12-04');
        expect(parseDayKey('2026-12-04')?.getTime()).toBe(new Date(2026, 11, 4).getTime());
        expect(parseDayKey('4 Dec')).toBeNull();
        expect(parseDayKey(null)).toBeNull();
    });
});

describe('datetime-local inputs', () => {
    it('round-trips through UTC ISO strings', () => {
        const local = '2026-12-04T09:15';
        expect(toLocalInput(fromLocalInput(local)!)).toBe(local);
        expect(fromLocalInput('')).toBeNull();
    });
});

describe('relative labels', () => {
    const now = new Date(2026, 11, 9, 12, 0);

    it('names nearby days', () => {
        expect(dayLabel(new Date(2026, 11, 9, 18), now)).toBe('Today');
        expect(dayLabel(new Date(2026, 11, 10), now)).toBe('Tomorrow');
        expect(dayLabel(new Date(2026, 11, 8), now)).toBe('Yesterday');
    });

    it('says how long ago something changed', () => {
        const ago = (ms: number) => new Date(now.getTime() - ms).toISOString();
        expect(fmtRelative(ago(10_000), now.getTime())).toBe('just now');
        expect(fmtRelative(ago(5 * 60_000), now.getTime())).toBe('5 min ago');
        expect(fmtRelative(ago(3 * 3_600_000), now.getTime())).toBe('3 h ago');
        expect(fmtRelative(ago(30 * 3_600_000), now.getTime())).toBe('yesterday');
    });
});

describe('event colours', () => {
    it('gives every occurrence of a series the same colour', () => {
        expect(colorFor(3)).toBe(colorFor(3));
        expect(colorFor(1)).not.toBe(colorFor(2));
    });
});

describe('times', () => {
    it('drops the leading zero and shortens for tight spaces', () => {
        const nine = new Date(2026, 11, 4, 9, 0);
        const halfPast = new Date(2026, 11, 4, 21, 30);
        expect(fmtTime(nine, 'en-US').replace(/\s/g, ' ')).toBe('9:00 AM');
        expect(fmtShortTime(nine, 'en-US')).toBe('9a');
        expect(fmtShortTime(halfPast, 'en-US')).toBe('9:30p');
        expect(fmtShortTime(halfPast, 'en-GB')).toBe('21:30');
    });
});

describe('due dates', () => {
    it('reads like speech', () => {
        const today = new Date(2026, 11, 9, 12);
        const plain = (text: string) => text.replace(/\s/g, ' ');
        expect(plain(fmtDue(new Date(2026, 11, 9, 14), 'en-US', today))).toBe('Today · 2 PM');
        expect(plain(fmtDue(new Date(2026, 11, 7, 9, 30), 'en-US', today))).toBe('Mon, Dec 7 · 9:30 AM');
        expect(plain(fmtDue(new Date(2026, 11, 7, 14), 'en-GB', today))).toBe('Mon 7 Dec · 14:00');
    });
});

describe('word count', () => {
    it('counts words, not Markdown', () => {
        expect(countWords('')).toBe(0);
        expect(countWords('# Trip to Japan\n\nPlan the **route** and book [hotels](https://example.com/x).')).toBe(9);
        expect(countWords('- [ ] buy tickets\n- [x] pack\n> a quote here\n```js\nlet x = 1;\n```')).toBe(9);
        expect(countWords("It's well-known — 3.5 times")).toBe(4);
    });
    it('rounds reading time', () => {
        expect(readingMinutes(0)).toBe(0);
        expect(readingMinutes(30)).toBe(1);
        expect(readingMinutes(1100)).toBe(5);
    });
});
