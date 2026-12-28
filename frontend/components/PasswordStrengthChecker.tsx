'use client';

import { useState, type FocusEvent } from 'react';
import { Icon } from '../sections/Home/icons';
import './password-checks.css';

// Mirrors backend/src/auth/validators/password.validator.ts.
const MAX_CHARACTERS = 64;
/** The server's hash ignores everything after 72 bytes; accented letters and emoji take more than one. */
const tooManyBytes = (password: string) => new TextEncoder().encode(password).length > 72;

const requirements: { id: string; label: string; test: (password: string) => boolean }[] = [
  { id: 'length', label: `8 to ${MAX_CHARACTERS} characters`, test: password => password.length >= 8 && password.length <= MAX_CHARACTERS && !tooManyBytes(password) },
  { id: 'uppercase', label: 'A capital letter', test: password => /[A-Z]/.test(password) },
  { id: 'lowercase', label: 'A small letter', test: password => /[a-z]/.test(password) },
  { id: 'number', label: 'A number', test: password => /[0-9]/.test(password) },
];

export function validatePassword(password: string): boolean {
  return requirements.every(rule => rule.test(password));
}

const RULES_ID = 'password-rules';

/** `failed` turns true once the person leaves the field or submits with rules still open, and false again as they type. */
export function usePasswordCheck(password: string) {
  const [left, setLeft] = useState('');
  return {
    failed: Boolean(password) && left === password && !validatePassword(password),
    leave: () => setLeft(password),
    // The eye button inside the same box does not count as leaving.
    onBlur: (event: FocusEvent<HTMLInputElement>) => { if (!event.currentTarget.closest('.f-box')?.contains(event.relatedTarget)) setLeft(password); },
    describedBy: RULES_ID,
  };
}

/** The rule as one line before typing, then four checks that tick quietly. Open ones turn red only when `failed`. */
export default function PasswordStrengthChecker({ password, failed = false }: { password: string; failed?: boolean }) {
  const complete = validatePassword(password);
  return <div id={RULES_ID} className="pw-rules">
    {!password ? <p className="k-note">Use 8 to {MAX_CHARACTERS} characters with a capital letter, a small letter and a number.</p>
      : <ul className="f-rules" aria-label="Password requirements">{requirements.map(rule => {
        const met = rule.test(password), missing = failed && !met;
        return <li key={rule.id} className={met ? 'is-met' : missing ? 'is-missing' : ''}>
          {met || missing ? <Icon name={met ? 'check' : 'close'} size={16}/> : <i className="pw-open" aria-hidden="true"/>}
          <span>{rule.label}<span className="visually-hidden">{met ? ', done' : ', still needed'}</span></span>
        </li>;
      })}</ul>}
    {password.length <= MAX_CHARACTERS && tooManyBytes(password) && <p className="k-note">Too long. Accented letters and emoji take more room.</p>}
    <span className="visually-hidden" role="status">{complete ? 'Password meets every requirement.' : ''}</span>
  </div>;
}
