'use client';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Icon } from '../components/Icon';

const API = (process.env.NEXT_PUBLIC_API_URL || 'https://physiquequest-api.onrender.com/api').replace(/\/+$/, '');
const OPEN = 'pq:early-access';
export const openEarlyAccess = () => window.dispatchEvent(new Event(OPEN));

type Kind = 'cta' | 'nav' | 'menu';
/** Any of these opens the one sign-up dialog that EarlyAccessDialog mounts. */
export function EarlyAccessButton({ kind = 'cta', label = 'Get early access', onClick }: { kind?: Kind; label?: string; onClick?: () => void }) {
  const go = () => { onClick?.(); openEarlyAccess(); };
  if (kind === 'nav') return <button type="button" className="pq-nav-cta" onClick={go}>{label}</button>;
  if (kind === 'menu') return <button type="button" className="pq-menu-dl" onClick={go}>{label}</button>;
  return (
    <button type="button" className="pq-cta" onClick={go}>
      <Icon name="smartphone" size={22} />
      <span><small>Free · Android · Limited spots</small>{label}</span>
    </button>
  );
}

const messageOf = (body: unknown) => {
  const m = (body as { message?: unknown } | null)?.message;
  return Array.isArray(m) ? String(m[0]) : typeof m === 'string' ? m : '';
};

export function EarlyAccessDialog() {
  const ref = useRef<HTMLDialogElement>(null);
  const [state, setState] = useState<'idle' | 'sending' | 'done'>('idle');
  const [error, setError] = useState('');
  const [sent, setSent] = useState({ firstName: '', email: '' });

  useEffect(() => {
    const open = () => {
      if (!ref.current?.open) ref.current?.showModal();
      // The API sleeps on Render's free tier; wake it while the person types.
      fetch(API.replace(/\/api$/, '') + '/health', { mode: 'no-cors' }).catch(() => undefined);
    };
    window.addEventListener(OPEN, open);
    if (location.hash === '#early-access') open();
    return () => window.removeEventListener(OPEN, open);
  }, []);

  const close = () => { ref.current?.close(); if (state === 'done') { setState('idle'); setError(''); } };

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>;
    setState('sending'); setError('');
    const abort = new AbortController();
    const timer = window.setTimeout(() => abort.abort(), 60_000);
    try {
      const res = await fetch(`${API}/early-access`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: abort.signal,
        body: JSON.stringify({ firstName: data.firstName, lastName: data.lastName, email: data.email, ...(data.website ? { website: data.website } : {}) }),
      });
      if (!res.ok) {
        const text = res.status === 429 ? 'Too many tries. Please wait a minute and try again.'
          : res.status === 400 || res.status === 409 ? messageOf(await res.json().catch(() => null)) || 'Check your details and try again.'
          : 'Something went wrong on our end. Please try again in a moment.';
        throw new Error(text);
      }
      setSent({ firstName: data.firstName.trim(), email: data.email.trim() });
      setState('done');
    } catch (e) {
      setError(e instanceof Error && e.name !== 'AbortError' && e.name !== 'TypeError' ? e.message : 'We couldn’t reach PhysiqueQuest. Check your connection and try again.');
      setState('idle');
    } finally { window.clearTimeout(timer); }
  }

  return (
    <dialog ref={ref} className="pq-dialog" aria-labelledby="pq-ea-title" onClick={e => { if (e.target === ref.current) close(); }}>
      <button type="button" className="pq-dialog-x" onClick={close} aria-label="Close"><Icon name="close" size={18} /></button>
      {state === 'done' ? (
        <div className="pq-ea-done" role="status">
          <span className="pq-icon"><Icon name="trophy" size={22} /></span>
          <h2 id="pq-ea-title">You&apos;re on the list, {sent.firstName}.</h2>
          <p>We invite testers in small waves. When your spot opens, we&apos;ll reach out at <b>{sent.email}</b>. Create your account with that same email.</p>
          <button type="button" className="pq-nav-cta" onClick={close}>Done</button>
        </div>
      ) : (
        <form onSubmit={submit}>
          <p className="pq-eyebrow">Early access</p>
          <h2 id="pq-ea-title">Be one of the first to train with PhysiqueQuest.</h2>
          <p className="pq-ea-sub">Spots are limited while we test. Only invited emails can create an account before launch.</p>
          <div className="pq-ea-row">
            <label>First name<input name="firstName" autoComplete="given-name" required maxLength={60} /></label>
            <label>Last name<input name="lastName" autoComplete="family-name" required maxLength={60} /></label>
          </div>
          <label>Email address<input name="email" type="email" autoComplete="email" inputMode="email" required maxLength={254} /></label>
          <label className="pq-hp" aria-hidden="true">Website<input name="website" tabIndex={-1} autoComplete="off" /></label>
          {error && <p className="pq-ea-error" role="alert"><Icon name="warning" size={16} />{error}</p>}
          <button className="pq-cta pq-ea-submit" disabled={state === 'sending'}>
            <span>{state === 'sending' ? 'Signing you up…' : 'Request early access'}</span>
          </button>
          <p className="pq-ea-note">We only use your name and email to manage early access and contact you about it. See our <a href="/privacy">Privacy Policy</a>.</p>
        </form>
      )}
    </dialog>
  );
}
