'use client';
import { useEffect, useRef, useState, type FormEvent } from 'react';

const API = (process.env.NEXT_PUBLIC_API_URL || 'https://physiquequest-api.onrender.com/api').replace(/\/+$/, '');

const messageOf = (body: unknown) => {
  const m = (body as { message?: unknown } | null)?.message;
  return Array.isArray(m) ? String(m[0]) : typeof m === 'string' ? m : '';
};

export function EarlyAccessForm() {
  const [state, setState] = useState<'idle' | 'sending' | 'done'>('idle');
  const [error, setError] = useState('');
  const [sent, setSent] = useState({ firstName: '', email: '' });
  const box = useRef<HTMLDivElement>(null), done = useRef<HTMLHeadingElement>(null);

  // The API sleeps on Render's free tier; wake it when the form comes into view, so sending is quick.
  useEffect(() => {
    const watcher = new IntersectionObserver(([entry]) => { if (entry.isIntersecting) { watcher.disconnect(); fetch(API.replace(/\/api$/, '') + '/health', { mode: 'no-cors' }).catch(() => undefined); } });
    watcher.observe(box.current!); return () => watcher.disconnect();
  }, []);
  useEffect(() => { if (state === 'done') done.current?.focus(); }, [state]);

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
        const text = res.status === 429 ? 'Too many tries. Wait a minute, then send it again.'
          : res.status === 400 || res.status === 409 ? messageOf(await res.json().catch(() => null)) || 'Check your details, then send it again.'
          : 'Your request was not saved. Send it again in a moment.';
        throw new Error(text);
      }
      setSent({ firstName: data.firstName.trim(), email: data.email.trim() });
      setState('done');
    } catch (e) {
      setError(e instanceof Error && e.name !== 'AbortError' && e.name !== 'TypeError' ? e.message : 'We could not reach PhysiqueQuest. Check your connection, then send it again.');
      setState('idle');
    } finally { window.clearTimeout(timer); }
  }

  return (
    <div className="join" ref={box}>
      {state === 'done' ? (
        <>
          <h2 ref={done} tabIndex={-1}>You&apos;re on the list, {sent.firstName}.</h2>
          <p>We invite testers in small groups. When your spot opens, we&apos;ll write to <b>{sent.email}</b>. Create your account with that same email.</p>
        </>
      ) : (
        <>
          <h2>Put your name on the bar.</h2>
          <p>We invite testers in small groups and write to you when your spot opens.</p>
          <form onSubmit={submit}>
            <label>First name<input name="firstName" autoComplete="given-name" required maxLength={60} /></label>
            <label>Last name<input name="lastName" autoComplete="family-name" required maxLength={60} /></label>
            <label className="full">Email<input name="email" type="email" autoComplete="email" inputMode="email" required maxLength={254} aria-describedby="join-note" /></label>
            <label className="trap" aria-hidden="true">Website<input name="website" tabIndex={-1} autoComplete="off" /></label>
            {error && <p className="full error" role="alert">{error}</p>}
            <button className="button full" disabled={state === 'sending'}>{state === 'sending' ? 'Sending your request' : 'Request early access'}</button>
          </form>
          <p className="note" id="join-note">Your name and email are used only for early access. <a href="/privacy">Privacy Policy</a></p>
        </>
      )}
    </div>
  );
}
