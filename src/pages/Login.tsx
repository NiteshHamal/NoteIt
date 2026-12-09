import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { Field, PasswordField } from '../components/AuthFields';
import { useAuth } from '../context/AuthContext';
import { ApiError } from '../lib/api';
import { useDocumentTitle } from '../lib/useDocumentTitle';

export function Login() {
    useDocumentTitle('Log in');
    const { login } = useAuth();
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [remember, setRemember] = useState(false);
    const [errors, setErrors] = useState<{ email?: string; password?: string; form?: string }>({});
    const [busy, setBusy] = useState(false);

    async function submit(event: FormEvent) {
        event.preventDefault();
        setBusy(true);
        setErrors({});
        try {
            await login(email.trim(), password, remember);
        } catch (failure) {
            const error = failure as ApiError;
            const fields = { email: error.errors?.email?.[0], password: error.errors?.password?.[0] };
            if (error.status === 401 || error.status === 422 && fields.email?.toLowerCase().includes('credentials')) {
                // wrong email or password: one message, not a guess about which one
                setErrors({ form: 'That email and password don’t match. Check them and try again.' });
            } else if (fields.email || fields.password) {
                setErrors(fields);
            } else {
                setErrors({ form: error.status === 429 ? 'Too many attempts. Wait a minute, then try again.' : error.message });
            }
            setBusy(false);
        }
    }

    return (
        <>
            <h1 className="auth-title">Welcome back</h1>
            <p className="auth-sub">Log in to pick up where you left off.</p>

            {errors.form && <div className="auth-alert" role="alert">{errors.form}</div>}

            <form className="auth-form" onSubmit={submit} noValidate={false}>
                <Field label="Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)}
                    required autoFocus autoComplete="email" placeholder="you@example.com" error={errors.email} />
                <PasswordField label="Password" value={password} onChange={(e) => setPassword(e.target.value)}
                    required autoComplete="current-password" error={errors.password} />

                <label className="inline auth-remember">
                    <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} /> Keep me logged in
                </label>

                <button type="submit" className="btn primary auth-submit" disabled={busy}>
                    {busy && <span className="spinner" aria-hidden="true" />}{busy ? 'Logging in…' : 'Log in'}
                </button>
            </form>

            <p className="auth-switch">New to NoteIt? <Link to="/register">Create one</Link></p>
        </>
    );
}
