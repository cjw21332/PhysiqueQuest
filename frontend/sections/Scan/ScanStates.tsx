'use client';
import { useSyncExternalStore } from 'react';
import { Icon } from '../Home/icons';

const subscribe = (notify: () => void) => {
  window.addEventListener('online', notify);
  window.addEventListener('offline', notify);
  return () => { window.removeEventListener('online', notify); window.removeEventListener('offline', notify); };
};
/** The device's own internet state; the backend link is tracked separately by ConnectionContext. */
export const useDeviceOnline = () => useSyncExternalStore(subscribe, () => navigator.onLine, () => true);

// SessionBoundary re-checks the service on focus, so this asks for an immediate check.
const checkNow = () => window.dispatchEvent(new Event('focus'));

/** Explains why Scan is read-only: no internet, or internet but the service is still connecting. */
export function ScanConnectionBanner({ online }: { online: boolean }) {
  return <section className={`k-notice sn-conn${online ? '' : ' is-danger'}`} role="status" aria-live="polite">
    <span aria-hidden="true">{online ? <span className="sn-spinner" style={{ display: 'block' }}/> : <Icon name="warning" size={18}/>}</span>
    <span className="k-grow">
      <strong>{online ? 'Connecting to PhysiqueQuest…' : 'You’re offline'}</strong>
      <small>{online ? 'Showing saved meals. Logging unlocks once sync finishes.' : 'Showing saved meals. Logging unlocks when you reconnect.'}</small>
    </span>
    {online && <button type="button" className="k-text" onClick={checkNow}>Try again</button>}
  </section>;
}

/** Placeholder shaped like the dashboard so the page does not jump when data arrives. */
export function ScanSkeleton({ label = 'Loading your nutrition…' }: { label?: string }) {
  return <div className="k-page sn-stack" role="status" aria-busy="true" aria-label={label}>
    <p className="k-note" style={{ paddingTop: 16 }}>{label}</p>
    <div className="sn-skel-days">{Array.from({ length: 7 }, (_, i) => <span key={i} className="k-skel"/>)}</div>
    <span className="k-skel" style={{ minHeight: 120 }}/>
    <span className="k-skel" style={{ minHeight: 64 }}/>
    <span className="k-skel" style={{ minHeight: 240 }}/>
  </div>;
}

/** Shown when nothing was saved on this device for Scan to display. */
export function ScanEmptyState({ online, onRetry }: { online: boolean; onRetry: () => void }) {
  return <section className="k-page k-empty">
    <h2><strong>{online ? 'Your nutrition is still syncing' : 'No saved meals on this device'}</strong></h2>
    {!online && <p>Open Scan once while connected to keep meals offline.</p>}
    <button type="button" className="k-text" onClick={() => { checkNow(); onRetry(); }}>Try again</button>
  </section>;
}
