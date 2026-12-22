'use client';

import { useEffect, useRef } from 'react';

type ModalKind = 'login-failed' | 'email-registered' | 'registration-verified';

type Props = {
  kind: ModalKind;
  name?: string;
  email?: string;
  locked?: boolean;
  onPrimary: () => void;
  onSecondary?: () => void;
  onClose?: () => void;
};

const content: Record<ModalKind, { title: string; description: string; primary: string; secondary?: string; icon: string }> = {
  'login-failed': {
    title: 'Incorrect email or password',
    description: 'Check your details and try again. After 5 failed attempts, sign-in pauses for 15 minutes.',
    primary: 'Try again',
    icon: 'lock',
  },
  'email-registered': {
    title: 'Email already registered',
    description: '',
    primary: 'Log in instead',
    secondary: 'Use another email',
    icon: 'user-remove',
  },
  'registration-verified': {
    title: 'Email verified',
    description: '',
    primary: 'Continue setup',
    icon: 'user-check',
  },
};

export default function AuthOutcomeModal({ kind, email, locked = false, onPrimary, onSecondary, onClose }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => { dialog?.close(); if (opener?.isConnected) opener.focus(); };
  }, []);
  const item = content[kind];
  const description = kind === 'login-failed' && locked
    ? 'Too many attempts. Sign-in is paused for 15 minutes. Reset your password to get back into your account sooner.'
    : kind === 'email-registered'
    ? `${email || 'This email'} already has a PhysiqueQuest account. Log in instead, or use a different email address you can access.`
    : kind === 'registration-verified'
      ? `Registration is not complete until you finish your profile. It takes four quick steps, about two minutes.`
      : item.description;

  return <dialog ref={dialogRef} className="pq-sheet" aria-modal="true" aria-labelledby="auth-outcome-title" aria-describedby="auth-outcome-description" onCancel={event => { event.preventDefault(); onClose?.(); }}>
    <section className="au-outcome">
      <h2 id="auth-outcome-title">{locked && kind === 'login-failed' ? 'Sign-in paused' : item.title}</h2>
      <p id="auth-outcome-description">{description}</p>
      <div>
        <button className="pq-button is-primary" type="button" onClick={onPrimary} autoFocus>{locked && kind === 'login-failed' ? 'Reset password' : item.primary}</button>
        {item.secondary && onSecondary && !(locked && kind === 'login-failed') && <button className="pq-button" type="button" onClick={onSecondary}>{item.secondary}</button>}
      </div>
    </section>
  </dialog>;
}
