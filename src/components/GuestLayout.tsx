/** Sign-in and register pages: what NoteIt is on one side, the form on the other (stacked on phones). */
import { useEffect } from 'react';
import { Outlet } from 'react-router';
import { clearPersonalCopies } from '../lib/connection';
import { CalendarDays, FileText, SquareCheckBig, WifiOff } from './icons';

const FEATURES = [
    { Icon: FileText, title: 'Notes', text: 'Pages inside pages, with a fast editor: type / for headings, lists and to-dos.' },
    { Icon: SquareCheckBig, title: 'To-dos', text: 'Due dates, priorities, a list or a board, and an overdue view.' },
    { Icon: CalendarDays, title: 'Calendar', text: 'Repeating events, drag to reschedule, and a warning when plans clash.' },
    { Icon: WifiOff, title: 'Works offline', text: 'Install it like an app; what you last opened is still there without a connection.' },
];

export function GuestLayout() {
    useEffect(() => {
        document.body.className = 'guest';
        // Signed out (or about to sign in): drop any saved copies of the last user's data.
        clearPersonalCopies();
        return () => { document.body.className = ''; };
    }, []);

    return (
        <div className="auth-split">
            <aside className="auth-intro" aria-label="About NoteIt">
                <div className="auth-brand">
                    <img src="/favicon.svg" alt="" width="32" height="32" /> NoteIt
                </div>
                <h2 className="auth-pitch">Your notes, to-dos and calendar in one quiet place.</h2>
                <ul className="auth-features">
                    {FEATURES.map(({ Icon, title, text }) => (
                        <li key={title}>
                            <span className="auth-feature-icon" aria-hidden="true"><Icon /></span>
                            <span><strong>{title}</strong><span className="muted">{text}</span></span>
                        </li>
                    ))}
                </ul>
            </aside>
            <main className="auth-main">
                <div className="auth-panel">
                    <div className="auth-brand mobile-only">
                        <img src="/favicon.svg" alt="" width="32" height="32" /> NoteIt
                    </div>
                    <Outlet />
                </div>
            </main>
        </div>
    );
}
