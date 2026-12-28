'use client';

import { useEffect, useRef, useState, type ClipboardEvent, type FormEvent, type KeyboardEvent } from 'react';
import { api } from '../../lib/api';
import { Icon } from '../Home/icons';
import { useDarkTop } from '../../components/useDarkTop';
import { IconTile } from '../../components/Tone';
import PasswordStrengthChecker, { usePasswordCheck, validatePassword } from '../../components/PasswordStrengthChecker';
import './forgot.css';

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
  const passwordCheck = usePasswordCheck(password);
  const [showPassword, setShowPassword] = useState(false);
  const [resendSeconds, setResendSeconds] = useState(mode === 'register' ? RESEND_DELAY : 0);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const codeInputs = useRef<Array<HTMLInputElement | null>>([]);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const inFlight = useRef(false);
  useDarkTop(false);
  const verifyForm = useRef<HTMLFormElement>(null);
  const autoSubmitted = useRef('');
  // Reset and change walk through email → code → new password; the other modes only verify a code.

  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => { dialog?.close(); if (opener?.isConnected) opener.focus(); };
  }, []);

  useEffect(() => {
    const panel = dialogRef.current;
    ((panel?.querySelector('input:not([readonly])') ?? panel?.querySelector('.pq-sheet-foot button')) as HTMLElement | null)?.focus();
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
      passwordCheck.leave();
      setError('Your new password does not meet all the requirements.');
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

  const countdown = `${Math.floor(resendSeconds / 60)}:${String(resendSeconds % 60).padStart(2, '0')}`;
  const title = step === 'verify' ? 'Enter the code' : step === 'password' ? 'Create a new password' : step === 'success' ? 'Password updated' : mode === 'verify-email' ? 'Verify your email' : mode === 'change' ? 'Change your password' : 'Reset your password';
  // The arrow goes back to the email if it was typed here; otherwise it leaves.
  const back = () => { if (step === 'verify' && mode === 'reset') { setStep('reset'); setCode(''); setError(''); } else onClose(); };
  const failure = error && <p id="forgot-error" className="k-error" role="alert">{error}</p>;
  const heading = <h2 className="k-big">{title}</h2>;

  return <dialog ref={dialogRef} className="pq-sheet is-page" aria-modal="true" aria-label={title} onCancel={event => { event.preventDefault(); if (!busy) back(); }}>
    <div className={`pq-sheet-body fp${step === 'success' ? '' : ' is-short'}`}>
    {step !== 'success' && <div className="pq-sheet-head"><button type="button" className="k-icon" onClick={back} aria-label={mode === 'verify-email' ? 'Close' : 'Back'}><Icon name={mode === 'verify-email' ? 'close' : 'arrow-left'}/></button></div>}
    {step === 'reset' && <form onSubmit={event => void requestCode(event)} noValidate>
      <div className="pq-sheet-scroll">
        <div>{heading}<p className="k-lead">We’ll email you a 6-digit code.</p></div>
        <label className="k-field"><span className="k-label">{mode === 'reset' ? 'Email address' : 'Account email'}</span>{mode === 'reset'
          ? <input className="k-input" type="email" inputMode="email" autoCapitalize="none" autoComplete="email" required value={email} onChange={event => { setEmail(event.target.value); setError(''); }} aria-invalid={error ? true : undefined} aria-describedby={error ? 'forgot-error' : undefined} />
          : <input className="k-input" type="email" value={email} readOnly />}</label>
        {failure}
      </div>
      <div className="pq-sheet-foot"><button type="submit" className="pq-button is-primary" disabled={busy}>{busy ? 'Sending code…' : 'Send code'}</button></div>
    </form>}

    {step === 'verify' && <form ref={verifyForm} onSubmit={event => void verifyCode(event)}>
      <div className="pq-sheet-scroll">
        <div>{heading}<p className="k-lead">We sent a 6-digit code to <strong>{email}</strong>. It expires in 10 minutes.</p></div>
        <div className="fp-code" role="group" aria-label="6-digit verification code" aria-describedby={error ? 'forgot-error' : undefined} onPaste={pasteCode}>
          {Array.from({ length: OTP_LENGTH }, (_, index) => <input
            key={index}
            ref={element => { codeInputs.current[index] = element; }}
            className="k-input"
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
        {failure}
      </div>
      <div className="pq-sheet-foot"><button type="submit" className="pq-button is-primary" disabled={busy || !/^\d{6}$/.test(code)}>{busy ? 'Checking…' : 'Continue'}</button>
        {resendSeconds > 0 ? <p className="k-lead">Didn’t get it? Send again in {countdown}</p>
          : <p className="k-lead">Didn’t get it? <button type="button" className="k-text" onClick={() => void resendCode()} disabled={busy}>Send again</button></p>}
      </div>
    </form>}

    {step === 'password' && <form onSubmit={event => void confirm(event)} noValidate>
      <div className="pq-sheet-scroll">
        {heading}
        <label className="k-field"><span className="k-label">New password</span><div className="f-box"><input type={showPassword ? 'text' : 'password'} autoComplete="new-password" required value={password} onChange={event => { setPassword(event.target.value); setError(''); }} onBlur={passwordCheck.onBlur} aria-invalid={error || passwordCheck.failed ? true : undefined} aria-describedby={error ? `forgot-error ${passwordCheck.describedBy}` : passwordCheck.describedBy} /><button type="button" className="k-icon" onClick={() => setShowPassword(value => !value)} aria-label={showPassword ? 'Hide new password' : 'Show new password'} aria-pressed={showPassword}><Icon name={showPassword ? 'eyeOff' : 'eye'} size={22}/></button></div></label>
        <PasswordStrengthChecker password={password} failed={passwordCheck.failed}/>
        {failure}
      </div>
      <div className="pq-sheet-foot"><button type="submit" className="pq-button is-primary" disabled={busy}>{busy ? 'Updating…' : 'Update password'}</button></div>
    </form>}

    {step === 'success' && <>
      <div className="fp-done"><IconTile name="check" tone="green"/>{heading}<p className="k-lead">{mode === 'change' ? 'Use it the next time you sign in.' : 'Sign in with your new password.'}</p></div>
      <div className="pq-sheet-foot"><button type="button" className="pq-button is-primary" onClick={() => { onSuccess(); onClose(); }}>{mode === 'change' ? 'Done' : 'Back to sign in'}</button></div>
    </>}
  </div></dialog>;
}
