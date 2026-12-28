'use client';

import { useRef, useState, type FormEvent } from 'react';
import PasswordStrengthChecker, { usePasswordCheck, validatePassword } from '../../components/PasswordStrengthChecker';
import PolicyConsent from './PolicyConsent';
import PageBar from '../../components/PageBar';
import { Icon } from '../Home/icons';

type Props = {
  email: string;
  error: string;
  busy?: boolean;
  onErrorChange: (value: string) => void;
  onContinue: (password: string) => void | Promise<void>;
  onCancel: () => void;
};

export default function GoogleRegistrationPassword({ email, error, busy = false, onErrorChange, onContinue, onCancel }: Props) {
  const [password, setPassword] = useState('');
  const [consent, setConsent] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const submitting = useRef(false);
  const [pending, setPending] = useState(false);
  const working = busy || pending;
  const passwordCheck = usePasswordCheck(password);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (working || submitting.current) return;
    if (!validatePassword(password)) {
      passwordCheck.leave();
      onErrorChange('Please meet all password requirements.');
      return;
    }
    if (!consent) {
      onErrorChange('Agree to the terms and privacy policy to continue.');
      return;
    }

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
    <form className="k-screen au-screen" onSubmit={event => void submit(event)} aria-busy={working}>
      <div className="k-scroll"><div className="k-page">
        <PageBar onBack={onCancel} disabled={working}/>
        <h1 className="k-big">Create a password</h1>
        <p className="k-lead">For <strong>{email}</strong></p>
        <div className="au-form">
          <label className="k-field">
            <span className="k-label">Password</span>
            <div className="f-box">
              <input type={showPassword ? 'text' : 'password'} autoComplete="new-password" required disabled={working} value={password} onChange={event => setPassword(event.target.value)} onBlur={passwordCheck.onBlur} aria-invalid={passwordCheck.failed || undefined} aria-describedby={passwordCheck.describedBy} />
              <button type="button" className="k-icon" onClick={() => setShowPassword(value => !value)} aria-label={showPassword ? 'Hide password' : 'Show password'} aria-pressed={showPassword}><Icon name={showPassword ? 'eyeOff' : 'eye'} size={22}/></button>
            </div>
          </label>
          <PasswordStrengthChecker password={password} failed={passwordCheck.failed}/>
          <PolicyConsent checked={consent} onChange={setConsent} disabled={working} openInitially/>
          {error && <p className="k-error" role="alert">{error}</p>}
        </div>
        <div className="k-dock"><button type="submit" className="pq-button is-primary" disabled={working}>{working ? 'Please wait…' : 'Continue'}</button></div>
      </div></div>
    </form>
  );
}
