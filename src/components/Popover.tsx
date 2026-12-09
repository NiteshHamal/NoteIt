/** A small floating menu next to an anchor button. Closes on Escape or a mouse press outside it (or its anchor). */
import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';

interface PopoverProps {
    anchor: HTMLElement;
    align?: 'left' | 'right';
    /** Open above the anchor (for buttons at the bottom of the screen). */
    above?: boolean;
    className?: string;
    role?: string;
    onClose: () => void;
    children: ReactNode;
}

export function Popover({ anchor, align = 'left', above = false, className = '', role, onClose, children }: PopoverProps) {
    const ref = useRef<HTMLDivElement>(null);
    const onCloseRef = useRef(onClose);
    useEffect(() => {
        onCloseRef.current = onClose;
    });

    // Place it below the anchor, kept inside the window.
    useLayoutEffect(() => {
        const menu = ref.current;
        if (!menu) return;
        const rect = anchor.getBoundingClientRect();
        const top = above ? rect.top - menu.offsetHeight - 6 : rect.bottom + 6;
        menu.style.top = Math.max(8, Math.min(top, window.innerHeight - menu.offsetHeight - 8)) + 'px';
        const left = align === 'right' ? rect.right - menu.offsetWidth : rect.left;
        menu.style.left = Math.max(8, Math.min(left, window.innerWidth - menu.offsetWidth - 8)) + 'px';
    }, [anchor, align, above]);

    useEffect(() => {
        const onMouseDown = (event: MouseEvent) => {
            const target = event.target as Node;
            if (!ref.current?.contains(target) && !anchor.contains(target)) onCloseRef.current();
        };
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') onCloseRef.current();
        };
        document.addEventListener('mousedown', onMouseDown);
        document.addEventListener('keydown', onKeyDown);
        return () => {
            document.removeEventListener('mousedown', onMouseDown);
            document.removeEventListener('keydown', onKeyDown);
        };
    }, [anchor]);

    return (
        <div ref={ref} className={'menu ' + className} role={role}>
            {children}
        </div>
    );
}
