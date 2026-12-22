'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { getApiBaseUrl } from '../../lib/api';
import { appVersionHeaders, session } from '../../lib/session';

export default function VerifyEmailPage() {
  const [token, setToken] = useState('');
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('Open the verification link from your email, then confirm below.');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const readToken = () => {
      const incoming = new URLSearchParams(window.location.hash.slice(1)).get('token');
      if (incoming) { setToken(incoming); window.history.replaceState(null, '', '/verify-email'); }
    };
    readToken();
    window.addEventListener('hashchange', readToken);
    setEmail(session.current()?.email || '');
    return () => window.removeEventListener('hashchange', readToken);
  }, []);
  async function submit(confirm: boolean) {
    setBusy(true);
    try {
      const response = await fetch(`${getApiBaseUrl()}/auth/verification/${confirm ? 'confirm' : 'request'}`, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json', ...appVersionHeaders() }, body: JSON.stringify(confirm ? { token } : { email }), signal: AbortSignal.timeout(15_000) });
      if (!response.ok) throw Error(response.status === 429 ? 'Wait a minute before requesting another email.' : 'The link is invalid or expired, or delivery is unavailable. Request a new email.');
      const result = await response.json();
      if (confirm) {
        setToken(''); setMessage('Email verified. You can continue.');
        try { await session.refresh(getApiBaseUrl()); }
        catch { setMessage('Email verified. Sign in again to update your session.'); }
      } else if (['unavailable', 'console'].includes(result.developmentDelivery)) {
        setMessage('We couldn’t send your verification email right now. Please try again later.');
      } else setMessage(result.developmentDelivery === 'mailpit'
        ? 'If this address needs verification, open the message in your local Mailpit inbox and follow its verification link.'
        : 'If this address needs verification, an email has been sent. Check your inbox and spam folder, then open the link.');
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not verify. Check your connection.'); }
    finally { setBusy(false); }
  }
  return <main className="scene"><div className="app-shell"><section className="k-screen"><div className="k-scroll"><div className="k-page au-page">
    <div className="au-brand"><img src="/physiquequest-icon.png" width={32} height={32} alt=""/><span>PhysiqueQuest</span></div>
    <div className="au-heading"><h1>Verify your email</h1><p>Send a verification email, open its link, then select Confirm email.</p></div>
    <p className="k-notice" role="status">{message}</p>
    {token && <button type="button" className="pq-button is-primary" disabled={busy} onClick={() => void submit(true)}>Confirm email</button>}
    <form className="f-form" onSubmit={event => { event.preventDefault(); void submit(false); }}>
      <label className="k-field"><span className="k-label">Email address</span><input className="k-input" type="email" required value={email} onChange={event => setEmail(event.target.value)} autoComplete="email" /></label>
      <button className={`pq-button ${token ? '' : 'is-primary'}`} disabled={busy} type="submit">{busy ? 'Please wait…' : 'Send verification email'}</button>
    </form>
    <div className="k-pair"><Link className="k-text" href="/home">Continue to app</Link><Link className="k-text" href="/login">Sign in</Link></div>
  </div></div></section></div></main>;
}
