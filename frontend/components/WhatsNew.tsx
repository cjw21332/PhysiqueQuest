'use client';
import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { Icon } from '../sections/Home/icons';
import './whatsNew.css';

export const WHATS_NEW_VERSION = '1.9.0';
export const WHATS_NEW: { icon: string; title: string; text: string }[] = [
  { icon: 'plus', title: 'One Add food button', text: 'Scan now opens with Add food right under your daily summary: snap your plate, scan a label, or search and pick a recent food from one place.' },
  { icon: 'dumbbell', title: 'Clearer training setup', text: 'Pick from ten equipment types, including Kettlebell, Smith Machine, EZ Bar and Pull-Up Bar. Pull-ups and hanging moves now need Pull-Up Bar, so add it in Me › Training preference if you have one. Session length shows how many exercises you get, and each split previews your week.' },
  { icon: 'target', title: 'Goals with context', text: 'Goals show your current weight, how much is left and the weekly pace your date implies, plus your estimated daily calories.' },
  { icon: 'dumbbell', title: 'Weights your way', text: 'Coach can show every weight in kg or lbs, and each exercise lists the muscle it targets and the equipment it needs.' },
  { icon: 'trophy', title: 'Easier quests', text: 'Jump between Quests sections, tap a mission to go where it is done, see points vs XP clearly, and every leaderboard place is distinct: on equal points, whoever got there first ranks higher.' },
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
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (showThisLaunch === null) {
      let shown = false;
      try { shown = sessionStorage.getItem(SHOWN_KEY) === '1' || localStorage.getItem(SEEN_VERSION_KEY) === WHATS_NEW_VERSION; } catch {}
      // Never interrupt a live workout.
      showThisLaunch = !shown && !pathname?.startsWith('/coach/session');
      if (showThisLaunch) try { sessionStorage.setItem(SHOWN_KEY, '1'); localStorage.setItem(SEEN_VERSION_KEY, WHATS_NEW_VERSION); } catch {}
    }
    if (showThisLaunch) setOpen(true); else onClose();
  // Decide once per mount; later navigation must not reopen it.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { if (open && !dialog.current?.open) dialog.current?.showModal(); }, [open]);

  if (!open) return null;
  const close = () => { showThisLaunch = false; dialog.current?.close(); setOpen(false); onClose(); };
  return <dialog ref={dialog} className="whats-new" aria-labelledby="whats-new-title" onCancel={event => { event.preventDefault(); close(); }}>
    <header>
      <span className="whats-new-badge">Version {WHATS_NEW_VERSION}</span>
      <h2 id="whats-new-title">What&apos;s new</h2>
      <button type="button" className="whats-new-x" onClick={close} aria-label="Close what's new"><Icon name="close" size={18}/></button>
    </header>
    <ul>{WHATS_NEW.map(item => <li key={item.title}>
      <span className="whats-new-icon" aria-hidden="true"><Icon name={item.icon} size={18}/></span>
      <span><strong>{item.title}</strong><small>{item.text}</small></span>
    </li>)}</ul>
    <button type="button" className="whats-new-done" onClick={close} autoFocus>Got it</button>
  </dialog>;
}
