/** Routes. Signed-in pages share the sidebar layout; /login and /register share the guest layout. */
import { createBrowserRouter, Navigate, Outlet, RouterProvider, useLocation } from 'react-router';
import { AppLayout } from './components/AppLayout';
import { GuestLayout } from './components/GuestLayout';
import { useAuth } from './context/AuthContext';
import { Calendar } from './pages/Calendar';
import { Dashboard } from './pages/Dashboard';
import { Login } from './pages/Login';
import { Notes } from './pages/Notes';
import { Register } from './pages/Register';
import { Todos } from './pages/Todos';

/** While the first "who am I" check runs, or when the API cannot be reached. */
function Splash() {
    const { error, retry } = useAuth();
    return (
        <main className="splash" aria-busy={!error}>
            <img className="splash-logo" src="/favicon.svg" alt="" width="48" height="48" />
            {error ? (
                <>
                    <p className="error" role="alert">{error}</p>
                    <button type="button" className="btn primary" onClick={retry}>Try again</button>
                </>
            ) : (
                <p className="muted">Loading…</p>
            )}
        </main>
    );
}

function RequireUser() {
    const { user } = useAuth();
    const location = useLocation();
    if (user === undefined) return <Splash />;
    if (!user) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
    return <Outlet />;
}

function RequireGuest() {
    const { user } = useAuth();
    const location = useLocation();
    if (user === undefined) return <Splash />;
    if (user) {
        const from = (location.state as { from?: string } | null)?.from;
        return <Navigate to={from && from !== '/login' ? from : '/dashboard'} replace />;
    }
    return <Outlet />;
}

const router = createBrowserRouter([
    {
        element: <RequireGuest />,
        children: [{
            element: <GuestLayout />,
            children: [
                { path: '/login', element: <Login /> },
                { path: '/register', element: <Register /> },
            ],
        }],
    },
    {
        element: <RequireUser />,
        children: [{
            element: <AppLayout />,
            children: [
                { path: '/dashboard', element: <Dashboard />, handle: { mainClass: 'page-wrap' } },
                { path: '/notes/:id?', element: <Notes />, handle: { mainClass: 'notes-main' } },
                { path: '/todos', element: <Todos />, handle: { mainClass: 'page-wrap wide' } },
                { path: '/calendar', element: <Calendar />, handle: { mainClass: 'cal-page' } },
            ],
        }],
    },
    { path: '*', element: <Navigate to="/dashboard" replace /> },
]);

export function App() {
    return <RouterProvider router={router} />;
}
