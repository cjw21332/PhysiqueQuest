'use client';
import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { Icon } from '../sections/Home/icons';
import Sheet from './Sheet';

export const WHATS_NEW_VERSION = '1.9.15';
export const WHATS_NEW: { icon: string; title: string; text: string }[] = [
  { icon: 'search', title: 'Finds more foods', text: 'Search shows every match. If we do not know a food, search the web for it, and it is saved for next time.' },
  { icon: 'flash', title: 'Flash for food photos', text: 'Turn on Flash in the food scanner. The light stays on until you turn it off or close the camera.' },
  { icon: 'warning', title: 'This hurts', text: 'Tap it during a workout to swap or skip an exercise. We hide ones that may load the sore area.' },
  { icon: 'calendar', title: 'Weekly check-in', text: 'Coach sums up last week and suggests one change, with the reason.' },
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
  return <Sheet title="What's new" subtitle={`Version ${WHATS_NEW_VERSION}`} onClose={close} footer={<button type="button" className="pq-button is-primary" onClick={close}>Got it</button>}>
    <ul className="wn-list">{WHATS_NEW.map(item => <li key={item.title}><Icon name={item.icon} size={24}/><div><h3>{item.title}</h3><p>{item.text}</p></div></li>)}</ul>
  </Sheet>;
}
