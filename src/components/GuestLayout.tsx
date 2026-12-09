/** Sign-in and register pages: a centred card. */
import { useEffect } from 'react';
import { Outlet } from 'react-router';
import { clearPersonalCopies } from '../lib/connection';

export function GuestLayout() {
    useEffect(() => {
        document.body.className = 'guest';
        // Signed out (or about to sign in): drop any saved copies of the last user's data.
        clearPersonalCopies();
        return () => { document.body.className = ''; };
    }, []);

    return (
        <main className="auth-card">
            <img className="auth-logo" src="/favicon.svg" alt="" width="56" height="56" />
            <h1 className="brand big">NoteIt</h1>
            <p className="muted">Notes, to-dos and calendar in one place.</p>
            <Outlet />
        </main>
    );
}
