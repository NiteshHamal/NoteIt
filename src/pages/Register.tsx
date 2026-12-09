import { useState, type ChangeEvent, type FormEvent } from 'react';
import { Link } from 'react-router';
import { useAuth } from '../context/AuthContext';
import { ApiError } from '../lib/api';
import { useDocumentTitle } from '../lib/useDocumentTitle';

export function Register() {
    useDocumentTitle('Create account');
    const { register } = useAuth();
    const [form, setForm] = useState({ name: '', email: '', password: '' });
    const [errors, setErrors] = useState<Record<string, string[]>>({});
    const [message, setMessage] = useState('');
    const [busy, setBusy] = useState(false);

    const field = (name: keyof typeof form) => ({
        value: form[name],
        onChange: (e: ChangeEvent<HTMLInputElement>) => setForm({ ...form, [name]: e.target.value }),
        'aria-invalid': !!errors[name],
    });

    async function submit(event: FormEvent) {
        event.preventDefault();
        setBusy(true);
        setErrors({});
        setMessage('');
        try {
            await register(form.name, form.email, form.password);
        } catch (failure) {
            const error = failure as ApiError;
            if (Object.keys(error.errors ?? {}).length) setErrors(error.errors);
            else setMessage(error.message);
            setBusy(false);
        }
    }

    const errorFor = (name: string) => errors[name]?.[0] && <p className="error" role="alert">{errors[name][0]}</p>;

    return (
        <>
            <form className="stack" onSubmit={submit}>
                <label>
                    Name
                    <input type="text" {...field('name')} required autoFocus maxLength={100} autoComplete="name" />
                </label>
                {errorFor('name')}

                <label>
                    Email
                    <input type="email" {...field('email')} required autoComplete="email" />
                </label>
                {errorFor('email')}

                <label>
                    Password (min. 8 characters)
                    <input type="password" {...field('password')} required minLength={8} autoComplete="new-password" />
                </label>
                {errorFor('password')}
                {message && <p className="error" role="alert">{message}</p>}

                <button type="submit" className="btn primary" disabled={busy}>{busy ? 'Creating…' : 'Create account'}</button>
            </form>

            <p className="muted center">Already registered? <Link to="/login">Log in</Link></p>
        </>
    );
}
