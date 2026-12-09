/** Small shared pieces: priority pill, keyboard keys, skeleton rows, document title. */
import type { CSSProperties } from 'react';
import { capitalize } from '../lib/format';
import { isMac } from '../lib/shortcuts';
import type { Priority } from '../lib/types';

export function PriorityPill({ priority }: { priority: Priority }) {
    return <span className={'pill p-' + priority}>{capitalize(priority)}</span>;
}

const KEY_NAMES: Record<string, string> = { ArrowLeft: '←', ArrowRight: '→', Escape: 'Esc' };

/** "g n" -> g then n; "⌘ K" -> ⌘ K (Ctrl K off the Mac). */
export function Keys({ keys }: { keys: string }) {
    const parts = keys.split(' ');
    const then = keys.startsWith('g ');
    return (
        <>
            {parts.map((key, i) => (
                <span key={i}>
                    {then && i > 0 && <span className="then">then</span>}
                    <kbd className="kbd">{key === '⌘' && !isMac ? 'Ctrl' : (KEY_NAMES[key] ?? key)}</kbd>
                </span>
            ))}
        </>
    );
}

/** Grey placeholder rows shown while data loads. `widths` are CSS lengths for the text bar of each row. */
export function SkeletonRows({ widths, round = true }: { widths: string[]; round?: boolean }) {
    return (
        <>
            {widths.map((w, i) => (
                <div key={i} className="sk-row" aria-hidden="true">
                    {round && <span className="sk round" />}
                    <span className="sk" style={{ '--w': w } as CSSProperties} />
                </div>
            ))}
        </>
    );
}
