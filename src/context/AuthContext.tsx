/**
 * Who is signed in. Sign-in uses Sanctum's session cookie: GET /sanctum/csrf-cookie, then POST /auth/login.
 * `user` is undefined while the first check runs, null when signed out.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, ApiError, fetchCsrfCookie, setUnauthorizedHandler } from '../lib/api';
import { clearPersonalCopies } from '../lib/connection';
import type { User } from '../lib/types';

interface AuthState {
    user: User | null | undefined;
    /** Set when the first check could not reach the API. */
    error: string | null;
    retry: () => void;
    login: (email: string, password: string, remember: boolean) => Promise<void>;
    register: (name: string, email: string, password: string) => Promise<void>;
    logout: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
    const [user, setUser] = useState<User | null | undefined>(undefined);
    const [error, setError] = useState<string | null>(null);
    const [attempt, setAttempt] = useState(0);

    useEffect(() => {
        setUnauthorizedHandler(() => setUser(null));
    }, []);

    useEffect(() => {
        let cancelled = false;
        api.get<{ user: User }>('/auth/me', { allowUnauthorized: true })
            .then((response) => {
                if (cancelled) return;
                setError(null);
                setUser(response.user);
            })
            .catch((failure: ApiError) => {
                if (cancelled) return;
                if (failure.status === 401 || failure.status === 419) {
                    setError(null);
                    setUser(null);
                } else {
                    setError(failure.message);
                }
            });
        return () => { cancelled = true; };
    }, [attempt]);

    const login = useCallback(async (email: string, password: string, remember: boolean) => {
        await fetchCsrfCookie();
        const response = await api.post<{ user: User }>('/auth/login', { email, password, remember }, { allowUnauthorized: true });
        setUser(response.user);
    }, []);

    const register = useCallback(async (name: string, email: string, password: string) => {
        await fetchCsrfCookie();
        const response = await api.post<{ user: User }>('/auth/register', { name, email, password }, { allowUnauthorized: true });
        setUser(response.user);
    }, []);

    const logout = useCallback(async () => {
        try {
            await api.post('/auth/logout', undefined, { allowUnauthorized: true });
        } finally {
            await clearPersonalCopies();
            setUser(null);
        }
    }, []);

    const retry = useCallback(() => {
        setError(null);
        setAttempt((n) => n + 1);
    }, []);

    const value = useMemo(() => ({ user, error, retry, login, register, logout }), [user, error, retry, login, register, logout]);
    return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
    const value = useContext(AuthContext);
    if (!value) throw new Error('useAuth must be used inside <AuthProvider>');
    return value;
}

/** For pages behind sign-in: the user is always set there. */
export function useUser(): User {
    const { user } = useAuth();
    if (!user) throw new Error('useUser needs a signed-in user');
    return user;
}
