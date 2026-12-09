import { useState, type ChangeEvent, type FormEvent } from 'react';
import { Link } from 'react-router';
import { Field, PasswordField } from '../components/AuthFields';
import { useAuth } from '../context/AuthContext';
import { ApiError } from '../lib/api';
import { useDocumentTitle } from '../lib/useDocumentTitle';
import { Check } from '../components/icons';

const MIN_PASSWORD = 8;

export function Register() {
    useDocumentTitle('Create account');
    const { register } = useAuth();
    const [form, setForm] = useState({ name: '', email: '', password: '' });
    const [errors, setErrors] = useState<Record<string, string[]>>({});
    const [message, setMessage] = useState('');
    const [busy, setBusy] = useState(false);

    const set = (name: keyof typeof form) => (e: ChangeEvent<HTMLInputElement>) => {
        setForm({ ...form, [name]: e.target.value });
        // the error for a field goes away once you change it
        if (errors[name]) setErrors({ ...errors, [name]: [] });
    };

    async function submit(event: FormEvent) {
        event.preventDefault();
        setBusy(true);
        setErrors({});
        setMessage('');
        try {
            await register(form.name.trim(), form.email.trim(), form.password);
        } catch (failure) {
            const error = failure as ApiError;
            if (Object.keys(error.errors ?? {}).length) setErrors(error.errors);
            else setMessage(error.status === 429 ? 'Too many attempts. Wait a minute, then try again.' : error.message);
            setBusy(false);
        }
    }

    const long = form.password.length >= MIN_PASSWORD;

    return (
        <>
            <h1 className="auth-title">Create your account</h1>
            <p className="auth-sub">It’s free, and takes a few seconds.</p>

            {message && <div className="auth-alert" role="alert">{message}</div>}

            <form className="auth-form" onSubmit={submit}>
                <Field label="Name" type="text" value={form.name} onChange={set('name')} required autoFocus maxLength={100}
                    autoComplete="name" placeholder="What should we call you?" error={errors.name?.[0]} />
                <Field label="Email" type="email" value={form.email} onChange={set('email')} required
                    autoComplete="email" placeholder="you@example.com" error={errors.email?.[0]} />
                <PasswordField label="Password" value={form.password} onChange={set('password')} required minLength={MIN_PASSWORD}
                    autoComplete="new-password" error={errors.password?.[0]}
                    hint={<span className={'pw-rule' + (long ? ' ok' : '')}><Check /> At least {MIN_PASSWORD} characters</span>} />

                <button type="submit" className="btn primary auth-submit" disabled={busy}>
                    {busy && <span className="spinner" aria-hidden="true" />}{busy ? 'Creating your account…' : 'Create account'}
                </button>
            </form>

            <p className="auth-switch">Already have an account? <Link to="/login">Log in</Link></p>
        </>
    );
}
