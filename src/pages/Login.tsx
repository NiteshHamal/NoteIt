import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { useAuth } from '../context/AuthContext';
import { ApiError } from '../lib/api';
import { useDocumentTitle } from '../lib/useDocumentTitle';

export function Login() {
    useDocumentTitle('Log in');
    const { login } = useAuth();
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [remember, setRemember] = useState(false);
    const [errors, setErrors] = useState<Record<string, string>>({});
    const [busy, setBusy] = useState(false);

    async function submit(event: FormEvent) {
        event.preventDefault();
        setBusy(true);
        setErrors({});
        try {
            await login(email, password, remember);
        } catch (failure) {
            const error = failure as ApiError;
            setErrors({
                email: error.errors?.email?.[0] ?? (error.status === 401 ? 'These credentials do not match our records.' : error.message),
                password: error.errors?.password?.[0] ?? '',
            });
            setBusy(false);
        }
    }

    return (
        <>
            <form className="stack" onSubmit={submit}>
                <label>
                    Email
                    <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus autoComplete="email"
                        aria-invalid={!!errors.email} aria-describedby={errors.email ? 'email-error' : undefined} />
                </label>
                {errors.email && <p id="email-error" className="error" role="alert">{errors.email}</p>}

                <label>
                    Password
                    <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="current-password" />
                </label>
                {errors.password && <p className="error" role="alert">{errors.password}</p>}

                <label className="inline">
                    <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} /> Remember me
                </label>

                <button type="submit" className="btn primary" disabled={busy}>{busy ? 'Logging in…' : 'Log in'}</button>
            </form>

            <p className="muted center">No account? <Link to="/register">Create one</Link></p>
        </>
    );
}
