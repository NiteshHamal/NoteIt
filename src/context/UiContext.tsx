/**
 * Small app-wide UI: the toast (with an optional action such as Undo), delete-with-Undo,
 * and opening the quick search palette and the keyboard shortcut sheet.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

export interface ToastAction {
    label: string;
    onClick: () => void;
}

interface ToastState {
    id: number;
    message: string;
    action?: ToastAction;
}

interface UndoJob {
    commit: (keepalive: boolean) => Promise<unknown> | unknown;
    undo: () => void;
}

interface UiState {
    toast: (message: string, action?: ToastAction, ms?: number) => void;
    /**
     * Delete with Undo instead of "Are you sure?": the item disappears at once and the real request is sent after a
     * few seconds, unless Undo is pressed. Closing the tab sends it straight away (keepalive).
     */
    undoable: (message: string, job: UndoJob, ms?: number) => void;
    paletteOpen: boolean;
    setPaletteOpen: (open: boolean) => void;
    shortcutsOpen: boolean;
    setShortcutsOpen: (open: boolean) => void;
}

const UiContext = createContext<UiState | null>(null);

export function UiProvider({ children }: { children: ReactNode }) {
    const [current, setCurrent] = useState<ToastState | null>(null);
    const [paletteOpen, setPaletteOpen] = useState(false);
    const [shortcutsOpen, setShortcutsOpen] = useState(false);
    const timer = useRef<number | undefined>(undefined);
    const pending = useRef(new Set<{ run: (keepalive: boolean) => void }>());

    const toast = useCallback((message: string, action?: ToastAction, ms = 2500) => {
        window.clearTimeout(timer.current);
        setCurrent({ id: Date.now(), message, action });
        timer.current = window.setTimeout(() => setCurrent(null), ms);
    }, []);

    const undoable = useCallback((message: string, { commit, undo }: UndoJob, ms = 6000) => {
        let settled = false;
        const job = {
            run(keepalive: boolean) {
                if (settled) return;
                settled = true;
                window.clearTimeout(deadline);
                pending.current.delete(job);
                Promise.resolve()
                    .then(() => commit(keepalive))
                    .catch((error: Error) => {
                        undo();
                        toast(error.message || 'Could not delete.');
                    });
            },
        };
        const deadline = window.setTimeout(() => job.run(false), ms);
        pending.current.add(job);
        toast(message, {
            label: 'Undo',
            onClick() {
                if (settled) return;
                settled = true;
                window.clearTimeout(deadline);
                pending.current.delete(job);
                undo();
                toast('Restored');
            },
        }, ms);
    }, [toast]);

    // Closing the tab: send the deletes that are still waiting for their Undo window.
    useEffect(() => {
        const jobs = pending.current;
        const flush = () => jobs.forEach((job) => job.run(true));
        window.addEventListener('pagehide', flush);
        return () => window.removeEventListener('pagehide', flush);
    }, []);

    const value = useMemo(
        () => ({ toast, undoable, paletteOpen, setPaletteOpen, shortcutsOpen, setShortcutsOpen }),
        [toast, undoable, paletteOpen, shortcutsOpen],
    );

    return (
        <UiContext.Provider value={value}>
            {children}
            <div className="toast" role="status" aria-live="polite" hidden={!current}>
                {current?.message}
                {current?.action && (
                    <>
                        {' '}
                        <button
                            type="button"
                            className="toast-action"
                            onClick={() => {
                                const action = current.action;
                                setCurrent(null);
                                action?.onClick();
                            }}
                        >
                            {current.action.label}
                        </button>
                    </>
                )}
            </div>
        </UiContext.Provider>
    );
}

export function useUi(): UiState {
    const value = useContext(UiContext);
    if (!value) throw new Error('useUi must be used inside <UiProvider>');
    return value;
}
