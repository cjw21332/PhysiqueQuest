'use client';
import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { Icon } from '../sections/Home/icons';
import Sheet from './Sheet';

export const WHATS_NEW_VERSION = '1.9.9';
export const WHATS_NEW: { icon: string; title: string; text: string }[] = [
  { icon: 'camera', title: 'Track with camera', text: 'It learns your own range as you lift, and keeps counting when part of you is out of view. Your log gets every rep, with the full ones shown.' },
  { icon: 'eye', title: 'Review a video', text: 'Upload a set and say which exercise it is. You get the path, speed, a call on every rep and what to fix first.' },
  { icon: 'dumbbell', title: 'Weights filled in for you', text: 'Based on your last sessions. They go up when you hit your reps in every set, and you can always change them.' },
  { icon: 'pulse', title: 'Watches how you are doing', text: 'It warns you about risky form and slowing reps, and gives you more rest when you tire.' },
  { icon: 'book-open', title: 'App tour', text: 'A quick look at the main features. Open it in Profile.' },
  { icon: 'shield', title: 'Safety on every tracked set', text: 'If you stop moving, it checks on you, then tries to alert your emergency contact.' },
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
