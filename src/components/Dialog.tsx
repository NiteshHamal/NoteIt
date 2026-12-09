/** A modal <dialog>: opened with showModal() (focus trap, Esc, backdrop), closed by Esc or a click on the backdrop. */
import { useEffect, useRef, type ReactNode } from 'react';

interface DialogProps {
    open: boolean;
    onClose: () => void;
    className?: string;
    label?: string;
    labelledBy?: string;
    children: ReactNode;
}

export function Dialog({ open, onClose, className, label, labelledBy, children }: DialogProps) {
    const ref = useRef<HTMLDialogElement>(null);

    useEffect(() => {
        const dialog = ref.current;
        if (!dialog) return;
        if (open && !dialog.open) dialog.showModal();
        else if (!open && dialog.open) dialog.close();
    }, [open]);

    return (
        <dialog
            ref={ref}
            className={className}
            aria-label={label}
            aria-labelledby={labelledBy}
            onClose={() => { if (open) onClose(); }}
            onClick={(event) => { if (event.target === ref.current) onClose(); }}
        >
            {children}
        </dialog>
    );
}
