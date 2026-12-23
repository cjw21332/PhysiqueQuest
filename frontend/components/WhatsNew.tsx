'use client';
import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { Icon } from '../sections/Home/icons';
import Sheet from './Sheet';

export const WHATS_NEW_VERSION = '1.9.7';
export const WHATS_NEW: { icon: string; title: string; text: string }[] = [
  { icon: 'meal', title: 'Nutrition on your lock screen', text: 'See today’s calories, protein, carbs and fats without opening the app.' },
  { icon: 'bell', title: 'Alerts that arrive', text: 'Your daily check-in now comes from your phone, even offline. Send yourself a test in Notifications.' },
  { icon: 'trophy', title: 'New badges', text: 'All 62 are now enamel medals. Open one to share it as a story or a post.' },
  { icon: 'pulse', title: 'Line charts corrected', text: 'Some could draw the wrong shape. They now follow your numbers.' },
];
// Shown once per version: the device remembers the version it showed, so reopening the app does not
// repeat it. The per-launch flag stays honoured (tests and older builds set it).
const SHOWN_KEY = 'pq-whats-new-shown';
const SEEN_VERSION_KEY = 'pq-whats-new-seen-version';
// Decided once per page load, so React re-running the effect cannot report it closed while it is open.
let showThisLaunch: boolean | null = null;

/** Shows what changed in this version once per device. Render it only for signed-in users. */
export default function WhatsNew({ onClose }: { onClose: () => void }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (showThisLaunch === null) {
      let shown = false;
      try {
        const seen = localStorage.getItem(SEEN_VERSION_KEY);
        // First launch: nothing to compare against, so just record this version.
        if (seen === null) localStorage.setItem(SEEN_VERSION_KEY, WHATS_NEW_VERSION);
        shown = seen === null || sessionStorage.getItem(SHOWN_KEY) === '1' || seen === WHATS_NEW_VERSION;
      } catch {}
      // Never interrupt a live workout.
      showThisLaunch = !shown && !pathname?.startsWith('/coach/session');
      if (showThisLaunch) try { sessionStorage.setItem(SHOWN_KEY, '1'); localStorage.setItem(SEEN_VERSION_KEY, WHATS_NEW_VERSION); } catch {}
    }
    if (showThisLaunch) setOpen(true); else onClose();
  // Decide once per mount; later navigation must not reopen it.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!open) return null;
  const close = () => { showThisLaunch = false; setOpen(false); onClose(); };
  return <Sheet title="What's new" onClose={close} footer={<button type="button" className="pq-button is-primary" onClick={close}>Got it</button>}>
    <ul className="wn-list">{WHATS_NEW.map(item => <li key={item.title}><Icon name={item.icon} size={22}/><span><strong>{item.title}</strong><small>{item.text}</small></span></li>)}</ul>
    <p className="k-note">Version {WHATS_NEW_VERSION}</p>
  </Sheet>;
}
