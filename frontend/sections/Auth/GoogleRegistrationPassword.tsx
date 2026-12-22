'use client';

import { useRef, useState, type FormEvent } from 'react';
import PasswordStrengthChecker, { validatePassword } from '../../components/PasswordStrengthChecker';
import PolicyConsent from './PolicyConsent';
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
  const [confirmPassword, setConfirmPassword] = useState('');
  const [consent, setConsent] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const submitting = useRef(false);
  const [pending, setPending] = useState(false);
  const working = busy || pending;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (working || submitting.current) return;
    if (!validatePassword(password)) {
      onErrorChange('Please meet all password requirements.');
      return;
    }
    if (password !== confirmPassword) {
      onErrorChange('Your passwords do not match.');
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
      <div className="k-scroll"><div className="k-page au-page k-enter">
        <div className="au-heading">
          <h2>Create your account password</h2>
          <p>Set a password for <strong>{email}</strong>.</p>
        </div>
        <label className="k-field">
          <span className="k-label">Password</span>
          <div className="f-box">
            <input type={showPassword ? 'text' : 'password'} autoComplete="new-password" required disabled={working} value={password} onChange={event => setPassword(event.target.value)} />
            <button type="button" className="k-icon" onClick={() => setShowPassword(value => !value)} aria-label={showPassword ? 'Hide password' : 'Show password'} aria-pressed={showPassword}><Icon name={showPassword ? 'eyeOff' : 'eye'} size={20}/></button>
          </div>
        </label>
        <PasswordStrengthChecker password={password} />
        <label className="k-field">
          <span className="k-label">Confirm password</span>
          <div className="f-box">
            <input type={showConfirm ? 'text' : 'password'} autoComplete="new-password" required disabled={working} value={confirmPassword} onChange={event => setConfirmPassword(event.target.value)} />
            <button type="button" className="k-icon" onClick={() => setShowConfirm(value => !value)} aria-label={showConfirm ? 'Hide confirm password' : 'Show confirm password'} aria-pressed={showConfirm}><Icon name={showConfirm ? 'eyeOff' : 'eye'} size={20}/></button>
          </div>
        </label>
        <PolicyConsent checked={consent} onChange={setConsent} disabled={working} openInitially/>
        {error && <p className="k-error" role="alert">{error}</p>}
      <div className="au-actions">
        <button type="submit" className="pq-button is-primary" disabled={working}>{working ? 'Please wait…' : 'Continue to profile'}</button>
        <button type="button" className="pq-button" disabled={working} onClick={onCancel}>Cancel Google registration</button>
      </div>
      </div></div>
    </form>
  );
}
