'use client';

import { useRef, useState, type Ref, type FormEvent } from 'react';
import PasswordStrengthChecker, { validatePassword } from '../../components/PasswordStrengthChecker';
import PolicyConsent from './PolicyConsent';
import { Icon } from '../Home/icons';

type Props = {
  mode: 'register' | 'login';
  onModeChange: (mode: 'register' | 'login') => void;
  name: string;
  email: string;
  onNameChange: (value: string) => void;
  onEmailChange: (value: string) => void;
  onContinue: (password: string) => void | Promise<void>;
  error: string;
  onErrorChange: (value: string) => void;
  consent: boolean;
  onConsentChange: (value: boolean) => void;
  onForgotPassword: () => void;
  onGoogleAuth?: () => void | Promise<void>;
  busy?: boolean;
  emailInputRef?: Ref<HTMLInputElement>;
};

type FieldKey = 'name' | 'email' | 'password' | 'confirm';
type FieldErrors = Partial<Record<FieldKey, string>>;
const FIELD_ORDER: FieldKey[] = ['name', 'email', 'password', 'confirm'];
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Message under one field; the input points at it with aria-describedby. */
function FieldError({ id, message }: { id: string; message?: string }) {
  return message ? <small id={id} className="k-error">{message}</small> : null;
}

export default function AuthForm({ mode, onModeChange, name, email, onNameChange, onEmailChange, onContinue, error, onErrorChange, consent, onConsentChange, onForgotPassword, onGoogleAuth, busy = false, emailInputRef }: Props) {
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const submitting = useRef(false);
  const [pending, setPending] = useState(false);
  const [googlePending, setGooglePending] = useState(false);
  const [capsLock, setCapsLock] = useState(false);
  const working = busy || pending || googlePending;
  const register = mode === 'register';

  const clearField = (key: FieldKey) => setFieldErrors(current => current[key] ? { ...current, [key]: undefined } : current);
  const fieldAttrs = (key: FieldKey) => fieldErrors[key] ? { 'aria-invalid': true, 'aria-describedby': `auth-${key}-error` } : {};

  const handleGoogleAuth = async () => {
    if (!onGoogleAuth || working) return;
    setGooglePending(true);
    onErrorChange('');
    try {
      await onGoogleAuth();
    } catch (err) {
      onErrorChange(err instanceof Error ? err.message : 'Google sign-in could not be completed. Please try again.');
    } finally {
      setGooglePending(false);
    }
  };

  const passwordField = (key: 'password' | 'confirm', label: string, value: string, onChange: (value: string) => void, visible: boolean, toggle: () => void) => {
    const confirm = key === 'confirm';
    return (
      <>
        <label className="k-field">
          <span className="k-label">{label}</span>
          <div className="f-box">
            <input
              id={`auth-${key}`}
              type={visible ? 'text' : 'password'}
              placeholder={confirm ? 'Re-enter password' : register ? 'At least 8 characters' : undefined}
              value={value}
              onChange={e => { onChange(e.target.value); clearField(key); }}
              onKeyUp={e => setCapsLock(e.getModifierState('CapsLock'))}
              onBlur={() => setCapsLock(false)}
              maxLength={register ? 15 : undefined}
              autoComplete={register ? 'new-password' : 'current-password'}
              required
              disabled={working}
              {...fieldAttrs(key)}
            />
            <button
              type="button"
              className="k-icon"
              onClick={toggle}
              aria-label={visible ? `Hide ${confirm ? 'confirm password' : 'password'}` : `Show ${confirm ? 'confirm password' : 'password'}`}
              aria-pressed={visible}
            >
              <Icon name={visible ? 'eyeOff' : 'eye'} size={20}/>
            </button>
          </div>
        </label>
        <FieldError id={`auth-${key}-error`} message={fieldErrors[key]}/>
        {capsLock && !confirm && <small className="k-note" role="status">Caps Lock is on.</small>}
        {confirm && value && !fieldErrors.confirm && <small className={`k-note ${value === password ? 'is-ok' : ''}`} role="status">{value === password ? 'Passwords match.' : 'Passwords don’t match yet.'}</small>}
        {register && !confirm && <PasswordStrengthChecker password={value} />}
      </>
    );
  };

  /** Checks every field, marks the ones that fail, and moves focus to the first one. */
  const validate = (): FieldErrors => {
    const errors: FieldErrors = {};
    if (register && !name.trim()) errors.name = 'Enter your full name.';
    if (!EMAIL_PATTERN.test(email.trim())) errors.email = 'Enter a valid email address, like you@email.com.';
    if (register) {
      if (!validatePassword(password)) errors.password = 'Your password does not meet all the requirements above.';
      if (confirmPassword !== password) errors.confirm = 'Your passwords do not match.';
    } else if (!password) {
      errors.password = 'Enter your password.';
    }
    return errors;
  };

  const handleContinue = async (event: FormEvent) => {
    event.preventDefault();
    if (busy || submitting.current) return;
    const errors = validate();
    const first = FIELD_ORDER.find(key => errors[key]);
    if (first) {
      setFieldErrors(errors);
      onErrorChange('');
      requestAnimationFrame(() => document.getElementById(`auth-${first}`)?.focus());
      return;
    }
    setFieldErrors({});
    submitting.current = true;
    setPending(true);
    onErrorChange('');
    try {
      await onContinue(password);
    } catch (err) {
      onErrorChange(err instanceof Error ? err.message : 'Could not continue. Please try again.');
    } finally {
      submitting.current = false;
      setPending(false);
    }
  };

  return (
    <form className="k-screen au-screen" onSubmit={event => void handleContinue(event)} aria-busy={working} noValidate>
      <div className="k-scroll"><div className="k-page au-page k-enter">
        <div className="au-brand"><img src="/physiquequest-icon.png" width={32} height={32} alt=""/><span>PhysiqueQuest</span></div>
        <div className="au-heading">
          <h2>{register ? 'Create your account' : 'Welcome back'}</h2>
        </div>
        <div className="k-seg">
          <button type="button" disabled={working} aria-pressed={register} onClick={() => { onModeChange('register'); onErrorChange(''); setFieldErrors({}); }}>
            Register
          </button>
          <button type="button" disabled={working} aria-pressed={!register} onClick={() => { onModeChange('login'); onErrorChange(''); setFieldErrors({}); }}>
            Log in
          </button>
        </div>
        {register && (
          <label className="k-field">
            <span className="k-label">Full name</span>
            <div className="f-box">
              <input id="auth-name" autoComplete="name" required disabled={working} placeholder="Juan Dela Cruz" value={name} onChange={e => { onNameChange(e.target.value); clearField('name'); }} {...fieldAttrs('name')}/>
            </div>
          </label>
        )}
        {register && <FieldError id="auth-name-error" message={fieldErrors.name}/>}
        <label className="k-field">
          <span className="k-label">Email address</span>
          <div className="f-box">
            <input id="auth-email" ref={emailInputRef} type="email" inputMode="email" autoCapitalize="none" spellCheck={false} autoComplete="email" required disabled={working} placeholder="you@email.com" value={email} onChange={e => { onEmailChange(e.target.value); clearField('email'); }} {...fieldAttrs('email')}/>
          </div>
        </label>
        <FieldError id="auth-email-error" message={fieldErrors.email}/>
        {passwordField('password', 'Password', password, setPassword, showPassword, () => setShowPassword(v => !v))}
        {!register && <button type="button" className="k-text au-forgot" disabled={working} onClick={onForgotPassword}>Forgot password?</button>}
        {register && (
          <>
            {passwordField('confirm', 'Confirm password', confirmPassword, setConfirmPassword, showConfirmPassword, () => setShowConfirmPassword(v => !v))}
            <PolicyConsent checked={consent} onChange={onConsentChange} disabled={working}/>
          </>
        )}
        {error && <p className="k-error" role="alert">{error}</p>}
      <div className="au-actions">
        <button type="submit" className="pq-button is-primary" disabled={working}>
          {working ? register ? 'Creating account…' : 'Logging in…' : register ? 'Create account' : 'Log in'}
        </button>
        {onGoogleAuth && (
          <>
            <div className="au-or"><span>or</span></div>
            <button type="button" className="pq-button au-google" disabled={working} onClick={() => void handleGoogleAuth()}>
              <svg className="google-auth-mark" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.44c-.29 1.46-1.12 2.7-2.36 3.53v2.94h3.81c2.23-2.05 3.6-5.07 3.6-8.71Z"/>
                <path fill="#34A853" d="M12 24c3.24 0 5.96-1.08 7.95-2.92l-3.81-2.94c-1.08.72-2.46 1.15-4.14 1.15-3.18 0-5.88-2.14-6.84-5.02H1.22v3.04A12 12 0 0 0 12 24Z"/>
                <path fill="#FBBC05" d="M5.16 14.27A7.2 7.2 0 0 1 4.79 12c0-.79.14-1.55.37-2.27V6.69H1.22A12 12 0 0 0 0 12c0 1.94.46 3.77 1.22 5.31l3.94-3.04Z"/>
                <path fill="#EA4335" d="M12 4.71c1.77 0 3.35.61 4.6 1.81l3.45-3.45C17.95 1.14 15.24 0 12 0A12 12 0 0 0 1.22 6.69l3.94 3.04C6.12 6.85 8.82 4.71 12 4.71Z"/>
              </svg>
              {googlePending ? 'Connecting to Google…' : `${register ? 'Register' : 'Log in'} with Google`}
            </button>
          </>
        )}
        <p className="k-note au-switch">{register ? 'Already have an account?' : 'New to PhysiqueQuest?'} <button type="button" className="k-text" disabled={working} onClick={() => { onModeChange(register ? 'login' : 'register'); onErrorChange(''); setFieldErrors({}); }}>{register ? 'Log in' : 'Create an account'}</button></p>
      </div>
      </div></div>
    </form>
  );
}
