/** Form pieces for the sign-in pages: a labelled field with its error underneath, and a password field you can reveal. */
import { useId, useState, type InputHTMLAttributes, type KeyboardEvent, type ReactNode } from 'react';
import { Eye, EyeOff } from './icons';

interface FieldProps extends InputHTMLAttributes<HTMLInputElement> {
    label: string;
    error?: string;
    /** Extra help under the field (hidden while there is an error). */
    hint?: ReactNode;
    /** Something to the right of the label, e.g. a link. */
    aside?: ReactNode;
}

export function Field({ label, error, hint, aside, ...input }: FieldProps) {
    const id = useId();
    const describedBy = error ? id + '-error' : hint ? id + '-hint' : undefined;
    return (
        <div className={'auth-field' + (error ? ' has-error' : '')}>
            <div className="auth-label-row">
                <label htmlFor={id}>{label}</label>
                {aside}
            </div>
            <input id={id} aria-invalid={!!error} aria-describedby={describedBy} {...input} />
            {error ? <p id={id + '-error'} className="field-error" role="alert">{error}</p>
                : hint ? <div id={id + '-hint'} className="field-hint">{hint}</div> : null}
        </div>
    );
}

/** A password field with a show/hide button and a Caps Lock warning. */
export function PasswordField({ label, error, hint, aside, ...input }: Omit<FieldProps, 'type'>) {
    const id = useId();
    const [shown, setShown] = useState(false);
    const [capsLock, setCapsLock] = useState(false);
    const checkCaps = (event: KeyboardEvent<HTMLInputElement>) => setCapsLock(event.getModifierState?.('CapsLock') ?? false);
    const describedBy = error ? id + '-error' : hint || capsLock ? id + '-hint' : undefined;

    return (
        <div className={'auth-field' + (error ? ' has-error' : '')}>
            <div className="auth-label-row">
                <label htmlFor={id}>{label}</label>
                {aside}
            </div>
            <div className="password-wrap">
                <input id={id} type={shown ? 'text' : 'password'} aria-invalid={!!error} aria-describedby={describedBy}
                    {...input}
                    onKeyDown={checkCaps} onKeyUp={checkCaps} onBlur={() => setCapsLock(false)} />
                <button type="button" className="password-toggle" aria-label={shown ? 'Hide password' : 'Show password'}
                    aria-pressed={shown} aria-controls={id} onClick={() => setShown(!shown)}>
                    {shown ? <EyeOff /> : <Eye />}
                </button>
            </div>
            {error ? <p id={id + '-error'} className="field-error" role="alert">{error}</p> : (
                (hint || capsLock) && (
                    <div id={id + '-hint'} className="field-hint">
                        {capsLock && <span className="caps-warn">Caps Lock is on. </span>}
                        {hint}
                    </div>
                )
            )}
        </div>
    );
}
