'use client';

import { useEffect, useRef, useState, type ClipboardEvent, type FormEvent, type KeyboardEvent } from 'react';
import { api } from '../../lib/api';
import { Icon } from '../Home/icons';
import PasswordStrengthChecker, { validatePassword } from '../../components/PasswordStrengthChecker';

type Step = 'reset' | 'verify' | 'password' | 'success';
type Props = { onClose: () => void; onSuccess: () => void; mode?: 'reset' | 'change' | 'register' | 'verify-email'; accountEmail?: string; initialRequestId?: string; onRegister?: (requestId: string, code: string) => Promise<void> };
const OTP_LENGTH = 6;
const RESEND_DELAY = 60;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function ForgotPasswordFlow({ onClose, onSuccess, mode = 'reset', accountEmail, initialRequestId = '', onRegister }: Props) {
  const [step, setStep] = useState<Step>(mode === 'register' ? 'verify' : 'reset');
  const [email, setEmail] = useState(accountEmail ?? '');
  const [code, setCode] = useState('');
  const [requestId, setRequestId] = useState(initialRequestId);
  const [resetToken, setResetToken] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [resendSeconds, setResendSeconds] = useState(mode === 'register' ? RESEND_DELAY : 0);
  const [error, setError] = useState('');
  // Which password field the current error belongs to, so only that field is marked invalid.
  const [passwordErrorField, setPasswordErrorField] = useState<'password' | 'confirm'>('password');
  const [busy, setBusy] = useState(false);
  const codeInputs = useRef<Array<HTMLInputElement | null>>([]);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const inFlight = useRef(false);
  const verifyForm = useRef<HTMLFormElement>(null);
  const autoSubmitted = useRef('');
  // Reset and change walk through email → code → new password; the other modes only verify a code.
  const steps = mode === 'reset' || mode === 'change' ? 3 : 1;
  const stepNumber = step === 'reset' ? 1 : step === 'verify' ? 2 : 3;

  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => { dialog?.close(); if (opener?.isConnected) opener.focus(); };
  }, []);

  useEffect(() => {
    const panel = dialogRef.current?.querySelector('.forgot-password-modal:not(.forgot-password-modal-background)');
    ((panel?.querySelector('input:not([readonly])') ?? panel?.querySelector('button')) as HTMLElement | null)?.focus();
    if (step === 'verify') codeInputs.current[0]?.focus();
  }, [step]);

  useEffect(() => {
    if (step !== 'verify' || resendSeconds === 0) return;
    const timer = window.setTimeout(() => setResendSeconds(seconds => Math.max(0, seconds - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [step, resendSeconds]);

  const requestCode = async (event: FormEvent) => {
    event.preventDefault();
    if (inFlight.current) return;
    if (mode === 'reset' && !EMAIL_PATTERN.test(email.trim())) {
      setError('Enter a valid email address, like you@email.com.');
      return;
    }
    inFlight.current = true;
    setBusy(true);
    setError('');
    try {
      if (mode === 'verify-email') {
        const response = await api.requestAccountVerificationCode();
        setRequestId(response.requestId); setCode(''); setResendSeconds(RESEND_DELAY); setStep('verify');
        return;
      }
      const response = mode === 'change'
        ? await api.requestPasswordChange()
        : await api.requestPasswordReset(email.trim());
      if (response.delivery === 'unavailable' && !response.code) {
        setError(response.reason ?? 'Verification email is unavailable. Please contact support or try again later.');
        return;
      }
      setRequestId(response.requestId);
      setResetToken('');
      if (response.email) setEmail(response.email);
      setCode(response.delivery === 'unavailable' && response.code ? response.code : '');
      setResendSeconds(RESEND_DELAY);
      setStep('verify');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not request a verification code.');
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  const resendCode = async () => {
    if (inFlight.current || resendSeconds > 0) return;
    inFlight.current = true;
    setBusy(true);
    setError('');
    try {
      if (mode === 'register' || mode === 'verify-email') {
        const response = mode === 'register' ? await api.requestRegistrationCode(email.trim()) : await api.requestAccountVerificationCode();
        setRequestId(response.requestId); setCode(''); setResendSeconds(RESEND_DELAY);
        return;
      }
      const response = mode === 'change'
        ? await api.requestPasswordChange()
        : await api.requestPasswordReset(email.trim());
      if (response.delivery === 'unavailable' && !response.code) {
        setError(response.reason ?? 'Verification email is unavailable. Please contact support or try again later.');
        return;
      }
      setRequestId(response.requestId);
      setResetToken('');
      if (response.email) setEmail(response.email);
      setCode(response.delivery === 'unavailable' && response.code ? response.code : '');
      setResendSeconds(RESEND_DELAY);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not resend the verification code.');
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  const verifyCode = async (event: FormEvent) => {
    event.preventDefault();
    if (inFlight.current) return;
    setError('');
    if (!/^\d{6}$/.test(code)) {
      setError('Enter all 6 digits of your verification code.');
      return;
    }
    inFlight.current = true;
    setBusy(true);
    try {
      if (!requestId) throw new Error('Request a new verification code before continuing.');
      if (mode === 'verify-email') {
        await api.confirmAccountVerificationCode(requestId, code);
        onSuccess();
        return;
      }
      if (mode === 'register') {
        if (!onRegister) throw new Error('Registration is unavailable.');
        await onRegister(requestId, code);
        return;
      }
      const result = mode === 'change'
        ? await api.verifyPasswordChange(requestId, code)
        : await api.verifyPasswordResetCode(requestId, code);
      setResetToken(result.resetToken);
      setStep('password');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'That verification code is invalid or expired.');
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  const updateCodeAt = (index: number, rawValue: string) => {
    const digits = rawValue.replace(/\D/g, '');
    if (digits.length > 1) {
      const pasted = digits.slice(0, OTP_LENGTH);
      setCode(pasted);
      codeInputs.current[Math.min(pasted.length, OTP_LENGTH) - 1]?.focus();
      return;
    }
    const next = code.padEnd(OTP_LENGTH, ' ').split('');
    next[index] = digits || ' ';
    setCode(next.join('').trimEnd());
    if (digits && index < OTP_LENGTH - 1) codeInputs.current[index + 1]?.focus();
  };

  const handleCodeKeyDown = (index: number, event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowLeft' && index > 0) {
      event.preventDefault();
      codeInputs.current[index - 1]?.focus();
    } else if (event.key === 'ArrowRight' && index < OTP_LENGTH - 1) {
      event.preventDefault();
      codeInputs.current[index + 1]?.focus();
    } else if (event.key === 'Backspace' && !code[index] && index > 0) {
      codeInputs.current[index - 1]?.focus();
    }
  };

  const pasteCode = (event: ClipboardEvent<HTMLDivElement>) => {
    const pasted = event.clipboardData.getData('text').replace(/\D/g, '').slice(0, OTP_LENGTH);
    if (!pasted) return;
    event.preventDefault();
    setCode(pasted);
    codeInputs.current[Math.min(pasted.length, OTP_LENGTH) - 1]?.focus();
  };

  const confirm = async (event: FormEvent) => {
    event.preventDefault();
    if (inFlight.current) return;
    setError('');
    if (!validatePassword(password)) {
      setPasswordErrorField('password');
      setError('Your new password does not meet all the requirements.');
      return;
    }
    if (password !== confirmPassword) {
      setPasswordErrorField('confirm');
      setError('Passwords do not match.');
      return;
    }
    inFlight.current = true;
    setBusy(true);
    try {
      if (!resetToken) throw new Error('Verify your code again before updating the password.');
      const passwordData = { resetToken, password };
      if (mode === 'change') await api.confirmPasswordChange(passwordData);
      else await api.confirmPasswordReset(passwordData);
      setStep('success');
    } catch (err) {
      setPasswordErrorField('password');
      setError(err instanceof Error ? err.message : 'Could not update the password.');
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  // Submit once all six digits are in (typed or pasted); a wrong code is not resubmitted until it changes.
  useEffect(() => {
    if (step !== 'verify' || !/^\d{6}$/.test(code) || autoSubmitted.current === code || inFlight.current) return;
    autoSubmitted.current = code;
    verifyForm.current?.requestSubmit();
  }, [code, step]);

  const formatCountdown = `${String(Math.floor(resendSeconds / 60)).padStart(2, '0')}:${String(resendSeconds % 60).padStart(2, '0')}`;

  return <dialog ref={dialogRef} className="forgot-password-overlay" aria-modal="true" aria-label={step === 'verify' ? 'Check your email' : step === 'password' ? 'Set new password' : step === 'success' ? 'Password updated' : mode === 'verify-email' ? 'Verify your email' : mode === 'change' ? 'Change your password' : 'Reset your password'} onCancel={event => { event.preventDefault(); onClose(); }}>
    <div className={`forgot-password-modal forgot-step-${step}`}>
    {steps > 1 && step !== 'success' && <div className="forgot-progress" aria-label={`Step ${stepNumber} of ${steps}`} role="img">{Array.from({ length: steps }, (_, index) => <i key={index} className={index < stepNumber ? 'done' : ''}/>)}<span aria-hidden="true">Step {stepNumber} of {steps}</span></div>}
    {step === 'reset' && <>
      <div className="modal-header"><span className="forgot-step-icon" aria-hidden="true"><Icon name={mode === 'verify-email' ? 'mail' : 'lock'} size={20}/></span><h3>{mode === 'verify-email' ? 'Verify your email' : mode === 'change' ? 'Change your password' : 'Reset your password'}</h3><button type="button" className="close-btn" onClick={onClose} aria-label="Close"><Icon name="close" size={20}/></button></div>
      <form onSubmit={event => void requestCode(event)} noValidate>
        <div className="modal-body">
          <p className="modal-description">{mode === 'verify-email' ? 'Confirm your email address to finish verifying your account.' : mode === 'change' ? 'We’ll email a 6-digit code to the address on your account. It only takes a minute.' : 'Enter the email you signed up with. We’ll send a 6-digit code so you can choose a new password.'}</p>
          {mode === 'change' || mode === 'verify-email'
            ? <label className="forgot-field"><span>Account email</span><input type="email" value={email} readOnly /></label>
            : <label className="forgot-field"><span>Email address</span><input type="email" autoComplete="email" required value={email} onChange={event => { setEmail(event.target.value); setError(''); }} placeholder="you@email.com" aria-invalid={error ? true : undefined} aria-describedby={error ? 'forgot-error' : undefined} /></label>}
          {error && <p id="forgot-error" className="error-hint" role="alert">{error}</p>}
        </div>
        <div className="modal-footer"><button type="submit" className="btn-primary" disabled={busy}>{busy ? 'Sending code…' : 'Send code'}</button></div>
      </form>
    </>}

    {step === 'verify' && <>
      <div className="modal-header"><span className="forgot-step-icon" aria-hidden="true"><Icon name="mail" size={20}/></span><h3>Check your email</h3><button type="button" className="close-btn" onClick={onClose} aria-label="Close"><Icon name="close" size={20}/></button></div>
      <form ref={verifyForm} onSubmit={event => void verifyCode(event)}>
        <div className="modal-body">
          <p className="modal-description">Enter the 6-digit code we sent to <strong>{email}</strong>. It expires in 10 minutes.{mode === 'reset' && <> <button type="button" className="btn-link forgot-change-email" disabled={busy} onClick={() => { setStep('reset'); setCode(''); setError(''); }}>Wrong email?</button></>}</p>
          <div className="forgot-field">
            <span className="otp-label">6-digit code</span>
            <div className="otp-digit-inputs" role="group" aria-label="6-digit verification code" aria-describedby={error ? 'forgot-error' : undefined} onPaste={pasteCode}>
              {Array.from({ length: OTP_LENGTH }, (_, index) => <input
                key={index}
                ref={element => { codeInputs.current[index] = element; }}
                className="otp-digit"
                aria-label={`Digit ${index + 1} of ${OTP_LENGTH}`}
                inputMode="numeric"
                autoComplete={index === 0 ? 'one-time-code' : 'off'}
                pattern="[0-9]"
                maxLength={OTP_LENGTH}
                value={code[index] && code[index] !== ' ' ? code[index] : ''}
                onChange={event => updateCodeAt(index, event.target.value)}
                onKeyDown={event => handleCodeKeyDown(index, event)}
                aria-invalid={error ? true : undefined}
              />)}
            </div>
          </div>
          {error && <p id="forgot-error" className="error-hint" role="alert">{error}</p>}
        </div>
        <div className="modal-footer">
          <button type="submit" className="btn-primary" disabled={busy}>{busy ? 'Verifying…' : 'Verify code'}</button>
          <button type="button" className="btn-link resend-code-button" onClick={() => void resendCode()} disabled={busy || resendSeconds > 0}>
            {resendSeconds > 0 ? `Didn’t get it? Resend in ${formatCountdown}` : 'Didn’t get it? Resend code'}
          </button>
        </div>
      </form>
    </>}

    {step === 'password' && <>
      <div className="modal-header"><span className="forgot-step-icon" aria-hidden="true"><Icon name="shield" size={20}/></span><h3>{mode === 'change' ? 'Set new password' : 'Create new password'}</h3><button type="button" className="close-btn" onClick={onClose} aria-label="Close"><Icon name="close" size={20}/></button></div>
      <form onSubmit={event => void confirm(event)} noValidate>
        <div className="modal-body">
          <p className="modal-description">Code verified. Choose a new password you haven’t used here before.</p>
          <label className="forgot-field"><span>New password</span><div className="password-input-wrap"><input type={showPassword ? 'text' : 'password'} autoComplete="new-password" required minLength={8} maxLength={15} value={password} onChange={event => { setPassword(event.target.value); setError(''); }} aria-invalid={error && passwordErrorField === 'password' ? true : undefined} aria-describedby={error && passwordErrorField === 'password' ? 'forgot-error' : undefined} /><button type="button" className="eye-toggle" onClick={() => setShowPassword(value => !value)} aria-label={showPassword ? 'Hide new password' : 'Show new password'} aria-pressed={showPassword}><EyeIcon visible={showPassword} /></button></div></label>
          <PasswordStrengthChecker password={password} />
          <label className="forgot-field"><span>Confirm new password</span><div className="password-input-wrap"><input type={showConfirmPassword ? 'text' : 'password'} autoComplete="new-password" required minLength={8} maxLength={15} value={confirmPassword} onChange={event => { setConfirmPassword(event.target.value); setError(''); }} aria-invalid={error && passwordErrorField === 'confirm' ? true : undefined} aria-describedby={error && passwordErrorField === 'confirm' ? 'forgot-error' : undefined} /><button type="button" className="eye-toggle" onClick={() => setShowConfirmPassword(value => !value)} aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'} aria-pressed={showConfirmPassword}><EyeIcon visible={showConfirmPassword} /></button></div></label>
          {error && <p id="forgot-error" className="error-hint" role="alert">{error}</p>}
        </div>
        <div className="modal-footer"><button type="submit" className="btn-primary" disabled={busy}>{busy ? 'Updating…' : 'Update password'}</button></div>
      </form>
    </>}

    {step === 'success' && <>
      <div className="success-modal-content"><div className="success-icon"><Icon name="check" size={32} /></div><h3 className="success-title">Password updated</h3><p className="success-description">{mode === 'change' ? 'Your password was changed. Use it the next time you sign in.' : 'You’re all set. Sign in with your new password.'}</p></div>
      <div className="modal-footer"><button type="button" className="btn-primary" onClick={() => { onSuccess(); onClose(); }}>{mode === 'change' ? 'Done' : 'Back to sign in'}</button></div>
    </>}
  </div></dialog>;
}

function EyeIcon({ visible }: { visible: boolean }) {
  return <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d="M2.5 12s3.4-6 9.5-6 9.5 6 9.5 6-3.4 6-9.5 6-9.5-6-9.5-6Z" />
    <circle cx="12" cy="12" r="2.7" />
    {visible && <path d="m4 4 16 16" />}
  </svg>;
}
