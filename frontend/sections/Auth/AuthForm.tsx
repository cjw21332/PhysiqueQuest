'use client';

import { useRef, useState, type Ref, type FormEvent } from 'react';
import PasswordStrengthChecker, { usePasswordCheck, validatePassword } from '../../components/PasswordStrengthChecker';
import PolicyConsent from './PolicyConsent';
import PageBar from '../../components/PageBar';
import { useDarkTop } from '../../components/useDarkTop';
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
  onBack?: () => void;
  onGoogleAuth?: () => void | Promise<void>;
  busy?: boolean;
  emailInputRef?: Ref<HTMLInputElement>;
};

type FieldKey = 'name' | 'email' | 'password';
type FieldErrors = Partial<Record<FieldKey, string>>;
const FIELD_ORDER: FieldKey[] = ['name', 'email', 'password'];
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Message under one field; the input points at it with aria-describedby. */
function FieldError({ id, message }: { id: string; message?: string }) {
  return message ? <small id={id} className="k-error">{message}</small> : null;
}

export default function AuthForm({ mode, onModeChange, name, email, onNameChange, onEmailChange, onContinue, error, onErrorChange, consent, onConsentChange, onForgotPassword, onBack, onGoogleAuth, busy = false, emailInputRef }: Props) {
  const [showPassword, setShowPassword] = useState(false);
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const submitting = useRef(false);
  const [pending, setPending] = useState(false);
  const [googlePending, setGooglePending] = useState(false);
  const [capsLock, setCapsLock] = useState(false);
  const passwordCheck = usePasswordCheck(password);
  const working = busy || pending || googlePending;
  const register = mode === 'register';
  useDarkTop(register ? undefined : true); // the photo on the log in page

  const clearField = (key: FieldKey) => setFieldErrors(current => current[key] ? { ...current, [key]: undefined } : current);
  const fieldAttrs = (key: FieldKey) => {
    const rules = key === 'password' && register;
    const describedBy = [fieldErrors[key] && `auth-${key}-error`, rules && passwordCheck.describedBy].filter(Boolean).join(' ');
    return { ...((fieldErrors[key] || (rules && passwordCheck.failed)) && { 'aria-invalid': true }), ...(describedBy && { 'aria-describedby': describedBy }) };
  };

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

  /** Checks every field, marks the ones that fail, and moves focus to the first one. */
  const validate = (): FieldErrors => {
    const errors: FieldErrors = {};
    if (register && !name.trim()) errors.name = 'Enter your full name.';
    if (!EMAIL_PATTERN.test(email.trim())) errors.email = 'Enter a valid email address, like you@email.com.';
    if (register) {
      if (!validatePassword(password)) errors.password = 'Your password does not meet all the requirements.';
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
      passwordCheck.leave();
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

  const switchMode = () => { onModeChange(register ? 'login' : 'register'); onErrorChange(''); setFieldErrors({}); };
  // Log in keeps the label inside the field; the longer registration form shows it above.
  const field = register ? 'k-field' : 'k-field is-float', placeholder = register ? undefined : ' ';
  const fields = <>
    <label className={field}>
      <span className="k-label">Email address</span>
      <div className="f-box">
        <input id="auth-email" ref={emailInputRef} type="email" inputMode="email" autoCapitalize="none" spellCheck={false} autoComplete="email" required disabled={working} placeholder={placeholder} value={email} onChange={e => { onEmailChange(e.target.value); clearField('email'); }} {...fieldAttrs('email')}/>
      </div>
    </label>
    <FieldError id="auth-email-error" message={fieldErrors.email}/>
    <label className={field}>
      <span className="k-label">Password</span>
      <div className="f-box">
        <input
          id="auth-password"
          type={showPassword ? 'text' : 'password'}
          placeholder={placeholder}
          value={password}
          onChange={e => { setPassword(e.target.value); clearField('password'); }}
          onKeyUp={e => setCapsLock(e.getModifierState('CapsLock'))}
          onBlur={event => { setCapsLock(false); passwordCheck.onBlur(event); }}
          autoComplete={register ? 'new-password' : 'current-password'}
          required
          disabled={working}
          {...fieldAttrs('password')}
        />
        <button type="button" className="k-icon" onClick={() => setShowPassword(v => !v)} aria-label={showPassword ? 'Hide password' : 'Show password'} aria-pressed={showPassword}><Icon name={showPassword ? 'eyeOff' : 'eye'} size={22}/></button>
      </div>
    </label>
    <FieldError id="auth-password-error" message={fieldErrors.password}/>
    {register && <PasswordStrengthChecker password={password} failed={passwordCheck.failed}/>}
    {capsLock && <small className="k-note" role="status">Caps Lock is on.</small>}
  </>;
  const problem = error && <p className="k-error" role="alert">{error}</p>;
  const submit = <button type="submit" className="pq-button is-primary" disabled={working}>{working ? register ? 'Creating account…' : 'Logging in…' : register ? 'Create account' : 'Log in'}</button>;
  const others = <>
    {onGoogleAuth && <>
      <div className="au-or"><span>or</span></div>
      <button type="button" className="pq-button" disabled={working} onClick={() => void handleGoogleAuth()}>
        <svg className="google-auth-mark" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
          <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.44c-.29 1.46-1.12 2.7-2.36 3.53v2.94h3.81c2.23-2.05 3.6-5.07 3.6-8.71Z"/>
          <path fill="#34A853" d="M12 24c3.24 0 5.96-1.08 7.95-2.92l-3.81-2.94c-1.08.72-2.46 1.15-4.14 1.15-3.18 0-5.88-2.14-6.84-5.02H1.22v3.04A12 12 0 0 0 12 24Z"/>
          <path fill="#FBBC05" d="M5.16 14.27A7.2 7.2 0 0 1 4.79 12c0-.79.14-1.55.37-2.27V6.69H1.22A12 12 0 0 0 0 12c0 1.94.46 3.77 1.22 5.31l3.94-3.04Z"/>
          <path fill="#EA4335" d="M12 4.71c1.77 0 3.35.61 4.6 1.81l3.45-3.45C17.95 1.14 15.24 0 12 0A12 12 0 0 0 1.22 6.69l3.94 3.04C6.12 6.85 8.82 4.71 12 4.71Z"/>
        </svg>
        {googlePending ? 'Connecting to Google…' : 'Continue with Google'}
      </button>
    </>}
    <p className="au-switch">{register ? 'Already have an account?' : 'New here?'} <button type="button" className="k-text" disabled={working} onClick={switchMode}>{register ? 'Log in' : 'Create account'}</button></p>
  </>;

  return (
    <form className="k-screen au-screen" onSubmit={event => void handleContinue(event)} aria-busy={working} noValidate>
      <div className="k-scroll">
        {register ? <div className="k-page">
          <PageBar onBack={onBack}/>
          <h1 className="k-big">Create your account</h1>
          <p className="k-lead">It takes about 2 minutes.</p>
          <div className="au-form">
            <label className="k-field">
              <span className="k-label">Full name</span>
              <div className="f-box">
                <input id="auth-name" autoComplete="name" required disabled={working} value={name} onChange={e => { onNameChange(e.target.value); clearField('name'); }} {...fieldAttrs('name')}/>
              </div>
            </label>
            <FieldError id="auth-name-error" message={fieldErrors.name}/>
            {fields}
            <PolicyConsent checked={consent} onChange={onConsentChange} disabled={working}/>
            {problem}
            {others}
          </div>
          <div className="k-dock">{submit}</div>
        </div> : <div className="k-page">
          <div className="au-photo"><img src="/welcome/gym.webp" alt=""/></div>
          <div className="au-card">
            <img className="au-logo" src="/phiq-logo-768.png" width={92} height={92} alt="PhysiqueQuest"/>
            <h1>Welcome back</h1>
            {fields}
            {problem}
            {submit}
            <button type="button" className="k-text" disabled={working} onClick={onForgotPassword}>Forgot password?</button>
            {others}
          </div>
        </div>}
      </div>
    </form>
  );
}
