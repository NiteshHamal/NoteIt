/**
 * The signed-in app: sidebar (navigation, search, user, theme), offline banner, main area, quick search palette,
 * keyboard shortcuts. A page can put extra content into the sidebar with <SidebarSlot> (the Notes page tree).
 */
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Link, NavLink, Outlet, useLocation, useMatches, useNavigate } from 'react-router';
import { useAuth, useUser } from '../context/AuthContext';
import { useUi } from '../context/UiContext';
import { useOffline } from '../lib/connection';
import { handleShortcutKey, isMac, useShortcuts } from '../lib/shortcuts';
import { cycleTheme, THEME_LABELS, useTheme } from '../lib/theme';
import { Palette } from './Palette';
import { ShortcutSheet } from './ShortcutSheet';
import { CalendarDays, ChevronsLeft, FileText, House, Menu, Monitor, Moon, Search, SquareCheckBig, Sun } from './icons';

const SidebarSlotContext = createContext<HTMLElement | null>(null);

/** Renders its children into the sidebar, below the navigation. */
export function SidebarSlot({ children }: { children: ReactNode }) {
    const slot = useContext(SidebarSlotContext);
    return slot ? createPortal(children, slot) : null;
}

const NAV = [
    { to: '/dashboard', Icon: House, label: 'Dashboard' },
    { to: '/notes', Icon: FileText, label: 'Notes' },
    { to: '/todos', Icon: SquareCheckBig, label: 'To-dos' },
    { to: '/calendar', Icon: CalendarDays, label: 'Calendar' },
];

const THEME_ICONS = { system: Monitor, light: Sun, dark: Moon };

export function AppLayout() {
    const user = useUser();
    const { logout } = useAuth();
    const { setPaletteOpen, setShortcutsOpen } = useUi();
    const offline = useOffline();
    const theme = useTheme();
    const navigate = useNavigate();
    const location = useLocation();
    const matches = useMatches();
    const [slot, setSlot] = useState<HTMLElement | null>(null);
    const [sidebarOpen, setSidebarOpen] = useState(false);
    const mainClass = (matches.at(-1)?.handle as { mainClass?: string } | undefined)?.mainClass ?? 'container';

    useEffect(() => {
        document.body.className = 'app';
        return () => { document.body.className = ''; };
    }, []);

    useEffect(() => {
        document.body.classList.toggle('sb-visible', sidebarOpen);
    }, [sidebarOpen]);

    // Small screens: the sidebar closes when you go somewhere.
    const [lastPath, setLastPath] = useState(location.pathname);
    if (location.pathname !== lastPath) {
        setLastPath(location.pathname);
        setSidebarOpen(false);
    }

    // One keydown listener for registered shortcuts, plus ⌘K / Ctrl+K for search.
    useEffect(() => {
        const onKeyDown = (event: KeyboardEvent) => {
            if (!event.defaultPrevented && (event.metaKey || event.ctrlKey) && !event.altKey && event.key.toLowerCase() === 'k') {
                event.preventDefault();
                setPaletteOpen(true);
                return;
            }
            handleShortcutKey(event);
        };
        document.addEventListener('keydown', onKeyDown);
        return () => document.removeEventListener('keydown', onKeyDown);
    }, [setPaletteOpen]);

    useShortcuts([
        { keys: '?', label: 'Show keyboard shortcuts', run: () => setShortcutsOpen(true), group: 'Anywhere' },
        { keys: '⌘ K', label: 'Search, or run a command', run: null, group: 'Anywhere' },
        { keys: '/', label: 'Search (same as ⌘K)', run: () => setPaletteOpen(true), group: 'Anywhere' },
        { keys: 'g d', label: 'Go to Dashboard', run: () => navigate('/dashboard'), group: 'Anywhere' },
        { keys: 'g n', label: 'Go to Notes', run: () => navigate('/notes'), group: 'Anywhere' },
        { keys: 'g t', label: 'Go to To-dos', run: () => navigate('/todos'), group: 'Anywhere' },
        { keys: 'g c', label: 'Go to Calendar', run: () => navigate('/calendar'), group: 'Anywhere' },
    ]);

    const themeLabel = THEME_LABELS[theme];
    const ThemeIcon = THEME_ICONS[theme];

    return (
        <>
            <a className="skip-link" href="#main-content">Skip to content</a>
            <aside id="sidebar" className="sidebar" aria-label="Sidebar">
                <div className="sb-head">
                    <Link className="brand" to="/dashboard">
                        <img className="brand-logo" src="/favicon.svg" alt="" width="24" height="24" /> NoteIt
                    </Link>
                    <button type="button" className="icon-btn sb-close" aria-label="Close sidebar" onClick={() => setSidebarOpen(false)}><ChevronsLeft /></button>
                </div>

                <nav className="sb-nav">
                    <button type="button" className="sb-search-btn" onClick={() => setPaletteOpen(true)}>
                        <span className="ico" aria-hidden="true"><Search /></span> Search <kbd className="kbd">{isMac ? '⌘K' : 'Ctrl K'}</kbd>
                    </button>
                    {NAV.map((item) => (
                        <NavLink key={item.to} to={item.to}>
                            <span className="ico" aria-hidden="true"><item.Icon /></span> {item.label}
                        </NavLink>
                    ))}
                </nav>

                <div className="sb-body" ref={setSlot} />

                <div className="sb-foot">
                    <span className="avatar" aria-hidden="true">{user.name.charAt(0).toUpperCase()}</span>
                    <span className="sb-user" title={user.email}>{user.name}</span>
                    <button type="button" className="icon-btn" aria-label={themeLabel} title={themeLabel + ' (click to change)'} onClick={cycleTheme}>
                        <ThemeIcon />
                    </button>
                    <button type="button" className="btn small ghost" onClick={() => logout().then(() => navigate('/login'))}>Log out</button>
                </div>
            </aside>
            <div className="sb-backdrop" hidden={!sidebarOpen} onClick={() => setSidebarOpen(false)} />

            <div className="main">
                <div className="offline-banner" role="status" hidden={!offline}>
                    You’re offline. Showing the copies saved on this device; changes can’t be saved until you’re back online.
                </div>
                <button type="button" className="icon-btn sb-open" aria-label="Open sidebar" onClick={() => setSidebarOpen(true)}><Menu /></button>
                <main id="main-content" tabIndex={-1} className={mainClass}>
                    <SidebarSlotContext.Provider value={slot}>
                        <Outlet />
                    </SidebarSlotContext.Provider>
                </main>
            </div>

            <Palette />
            <ShortcutSheet />
        </>
    );
}
