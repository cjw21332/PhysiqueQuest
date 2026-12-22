'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '../../lib/api';
import { Icon } from '../Home/icons';
import '../../components/sheet.css';
import './quests.css';

export default function OfflineLeaderboard() {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [checking, setChecking] = useState(false);
  const [message, setMessage] = useState('');
  const back = () => router.push('/quests');
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => { if (element?.open) element.close(); };
  }, []);
  const retry = async () => {
    if (checking) return;
    if (!navigator.onLine) { setMessage('Still offline. Connect, then try again.'); return; }
    setChecking(true); setMessage('');
    try {
      await api.getLeaderboard('week');
      window.dispatchEvent(new Event('physiquequest:connection-restored'));
    } catch {
      setMessage('Still unable to connect. Check your connection and try again.');
    } finally { setChecking(false); }
  };
  return <section className="k-screen qx-offline" aria-label="Leaderboard">
    <div className="k-scroll" aria-hidden="true" inert><div className="k-page qx-preview">
      <header className="k-bar"><span className="k-icon"><span className="k-back"><Icon name="arrow" size={20}/></span></span><h2>Leaderboard</h2></header>
      <div><div className="k-seg"><button type="button" aria-pressed="true">Quests</button><button type="button" aria-pressed="false">Strength</button></div></div>
      <div className="k-chips qx-filters"><button type="button" className="k-chip" aria-pressed="true">This week</button><button type="button" className="k-chip">This month</button><button type="button" className="k-chip">All time</button></div>
      <section className="qx-podium k-block">{[2, 1, 3].map(rank => <div className={`qx-place is-rank-${rank}`} key={rank}>{rank === 1 && <span className="qx-crown"><Icon name="crown" size={22}/></span>}<span className="qx-avatar">—</span><strong>—</strong><small>— pts</small><span className="qx-step">{rank}</span></div>)}</section>
      <div className="k-group k-block" role="list">{[4, 5, 6].map(rank => <div className="k-row qx-rank-row" role="listitem" key={rank}><span className="qx-rank">{rank}</span><span className="qx-avatar">—</span><span className="k-grow"><strong>—</strong><small>— pts</small></span></div>)}</div>
    </div></div>
    <dialog ref={dialog} className="pq-sheet" aria-labelledby="leaderboard-offline-title" aria-describedby="leaderboard-offline-description" onCancel={event => { event.preventDefault(); back(); }}>
      <div className="qx-offline-body">
        <h2 id="leaderboard-offline-title">Connect to see rankings</h2>
        <p id="leaderboard-offline-description">Connect to Wi-Fi or mobile data to see the latest rankings.</p>
        {message && <p className="k-notice" role="status">{message}</p>}
        <button className="pq-button is-primary" type="button" disabled={checking} onClick={() => void retry()} autoFocus>{checking ? 'Checking connection…' : 'Try again'}</button>
        <button className="pq-button" type="button" disabled={checking} onClick={back}>Back to quests</button>
      </div>
    </dialog>
  </section>;
}
