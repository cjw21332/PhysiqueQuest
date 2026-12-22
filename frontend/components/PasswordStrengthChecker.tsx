'use client';

import { Icon } from '../sections/Home/icons';

interface PasswordRequirement {
  id: string;
  label: string;
  test: (password: string) => boolean;
}

const requirements: PasswordRequirement[] = [
  {
    id: 'length',
    label: '8-15 characters',
    test: (password) => password.length >= 8 && password.length <= 15,
  },
  {
    id: 'lowercase',
    label: 'At least one lowercase letter (a-z)',
    test: (password) => /[a-z]/.test(password),
  },
  {
    id: 'uppercase',
    label: 'At least one uppercase letter (A-Z)',
    test: (password) => /[A-Z]/.test(password),
  },
  {
    id: 'number',
    label: 'At least one number (0-9)',
    test: (password) => /[0-9]/.test(password),
  },
];

interface PasswordStrengthCheckerProps {
  password: string;
}

export default function PasswordStrengthChecker({ password }: PasswordStrengthCheckerProps) {
  if (!password) return null;

  return (
    <div className="f-rules">
      <p className="k-note">Password must contain:</p>
      <ul>
        {requirements.map((req) => {
          const isMet = req.test(password);
          return (
            <li key={req.id} className={isMet ? 'is-met' : ''}>
              <Icon name={isMet ? 'check' : 'unchecked'} size={16}/>
              <span>{req.label}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function validatePassword(password: string): boolean {
  return requirements.every((req) => req.test(password));
}
