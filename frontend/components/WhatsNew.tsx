'use client';
import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { Icon } from '../sections/Home/icons';
import Sheet from './Sheet';
import AppNotice from './AppNotice';

export const WHATS_NEW_VERSION = '1.9.16';
export const WHATS_NEW: { icon: string; title: string; text: string }[] = [
  { icon: 'tab-home', title: 'A new look', text: 'Every page is redesigned, with clearer text and fewer pop-ups.' },
  { icon: 'tab-coach', title: 'Your workout as a route', text: 'Coach shows where to start, where you are and what comes next.' },
  { icon: 'pulse', title: 'Muscles in 3D', text: 'Open Muscles in Progress and swipe to turn the body. Darker green means more sets.' },
  { icon: 'camera', title: 'Log food in fewer taps', text: 'Scan food opens the camera, and a photo has one step before it is analysed.' },
];
// Shown once per version: the device remembers the version it showed, so reopening the app does not
// repeat it. The per-launch flag stays honoured (tests and older builds set it).
const SHOWN_KEY = 'pq-whats-new-shown';
const SEEN_VERSION_KEY = 'pq-whats-new-seen-version';
// Decided once per page load, so React re-running the effect cannot report it closed while it is open.
let showThisLaunch: boolean | null = null;

/** Offers what changed in this version once per device, as a row on Home. Render it only for signed-in users.
 *  `onClose` says the launch has been decided; `onRow` whether the row is on screen. */
export default function WhatsNew({ onClose, onRow }: { onClose: () => void; onRow: (showing: boolean) => void }) {
  const pathname = usePathname();
  const [pending, setPending] = useState(false);
  const [open, setOpen] = useState(false);
  const showing = pending && pathname === '/home';

  useEffect(() => {
    if (showThisLaunch === null) {
      let shown = false;
      try {
        const seen = localStorage.getItem(SEEN_VERSION_KEY);
        // First launch: nothing to compare against, so just record this version.
        if (seen === null) localStorage.setItem(SEEN_VERSION_KEY, WHATS_NEW_VERSION);
        shown = seen === null || sessionStorage.getItem(SHOWN_KEY) === '1' || seen === WHATS_NEW_VERSION;
      } catch {}
      showThisLaunch = !shown;
    }
    setPending(showThisLaunch);
    onClose();
  // Decide once per mount; later navigation must not decide again.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Counted as seen only once the row has really been on screen.
  useEffect(() => {
    if (showing) try { sessionStorage.setItem(SHOWN_KEY, '1'); localStorage.setItem(SEEN_VERSION_KEY, WHATS_NEW_VERSION); } catch {}
    onRow(showing);
  }, [showing, onRow]);

  const close = () => { showThisLaunch = false; setOpen(false); setPending(false); };
  if (!open) return showing ? <AppNotice text={`What's new in ${WHATS_NEW_VERSION}`} onOpen={() => setOpen(true)} onClose={close} closeLabel="Dismiss what's new"/> : null;
  return <WhatsNewSheet onClose={close}/>;
}

/** Also opened from Settings, where it has no "seen" bookkeeping. */
export function WhatsNewSheet({ onClose }: { onClose: () => void }) {
  return <Sheet title="What's new" subtitle={`Version ${WHATS_NEW_VERSION}`} onClose={onClose} footer={<button type="button" className="pq-button is-primary" onClick={onClose}>Got it</button>}>
    <ul className="wn-list">{WHATS_NEW.map(item => <li key={item.title}><Icon name={item.icon} size={24}/><div><h3>{item.title}</h3><p>{item.text}</p></div></li>)}</ul>
  </Sheet>;
}
