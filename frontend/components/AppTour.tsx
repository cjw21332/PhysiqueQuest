'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useCurrentProfile } from '../hooks/useCurrentProfile';
import { getCurrentUser } from '../lib/auth';
import { OPEN_TOUR, startsByItself, TOUR, tourKey } from '../lib/tour';
import './app-tour.css';

type Box = { top: number; left: number; width: number; height: number };
const EDGE = 8;
/** How long a better match may keep a page's other parts waiting, and when the card stops waiting altogether. */
const PATIENCE = 1500, GIVE_UP = 8000;
// The member this launch was already decided for, so moving between pages never restarts the tour.
let decidedFor: string | null = null;

const shown = (element: Element | null): element is HTMLElement => Boolean(element && element.getClientRects().length && element.getBoundingClientRect().height);

/** Decides whether the tour starts, and opens it on request. `onSettled` tells the other pop-ups that they may come. */
export default function AppTour({ ready, onSettled }: { ready: boolean; onSettled: (settled: boolean) => void }) {
  const pathname = usePathname();
  const { profile, loading } = useCurrentProfile();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!ready || loading) return;
    const id = getCurrentUser()?.id ?? '';
    if (decidedFor === id) { if (!open) onSettled(true); return; }
    decidedFor = id;
    let off = true;
    // One introduction per launch: after What's New the tour waits for the next time the app opens.
    try { off = localStorage.getItem(tourKey(id)) === '1' || sessionStorage.getItem('pq-whats-new-shown') === '1'; } catch { /* Without storage it could never be turned off. */ }
    if (pathname === '/home' && startsByItself({ createdAt: profile?.createdAt, off })) setOpen(true); else onSettled(true);
  // Decided once the profile is there; later page changes must not reopen it.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, loading]);
  useEffect(() => {
    const start = () => { onSettled(false); setOpen(true); };
    window.addEventListener(OPEN_TOUR, start);
    return () => window.removeEventListener(OPEN_TOUR, start);
  }, [onSettled]);

  return open ? <Tour onClose={() => { setOpen(false); onSettled(true); }}/> : null;
}

function Tour({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const pathname = usePathname();
  const dialog = useRef<HTMLDialogElement>(null), card = useRef<HTMLDivElement>(null), heading = useRef<HTMLHeadingElement>(null);
  const [index, setIndex] = useState(0);
  const [never, setNever] = useState(() => { try { return localStorage.getItem(tourKey(getCurrentUser()?.id ?? '')) === '1'; } catch { return false; } });
  const [box, setBox] = useState<Box | null>(null);
  const [side, setSide] = useState<'' | 'is-top' | 'is-left'>('');
  const step = TOUR[index], last = index === TOUR.length - 1, here = pathname === step.path;

  useEffect(() => { const element = dialog.current; element?.showModal(); return () => element?.close(); }, []);
  useEffect(() => { if (!here) router.push(step.path); }, [here, router, step.path]);
  // The new step is read out, and Next stays one tap away.
  useEffect(() => { heading.current?.focus({ preventScroll: true }); card.current?.scrollTo(0, 0); }, [index]);

  // Finds the part this step is about, brings it into the space the card leaves free, and follows it while the page settles.
  useLayoutEffect(() => {
    setBox(null); setSide('');
    if (!here) return;
    const begun = Date.now();
    let element: HTMLElement | null = null, frame = 0;
    const find = () => {
      const all = step.target.map(selector => document.querySelector(selector)), best = all.findIndex(shown);
      return best === 0 || (best > 0 && Date.now() - begun > PATIENCE) ? all[best] as HTMLElement : null;
    };
    const place = () => {
      frame = requestAnimationFrame(place);
      if (!shown(element) || !element.isConnected) {
        element = find();
        if (!element) { if (Date.now() - begun > GIVE_UP) cancelAnimationFrame(frame); return; }
        const scroller = element.closest('.k-scroll, .home-content'), rect = element.getBoundingClientRect(), free = innerHeight - (card.current?.offsetHeight ?? 0) - 24;
        // Sits in the middle of the free space, but always clear of a sticky page header.
        scroller?.scrollBy({ top: rect.top - Math.max(96, (free - rect.height) / 2), behavior: 'instant' });
      }
      const rect = element.getBoundingClientRect(), height = (card.current?.offsetHeight ?? 0) + 28, width = (card.current?.offsetWidth ?? 0) + 28;
      // On a wide screen the card stands beside the part. Otherwise it is below, or above when that covers less of it.
      const wide = innerWidth >= 760, right = wide && rect.right <= innerWidth - width, left = wide && !right && rect.left >= width, beside = right || left;
      const under = Math.min(rect.bottom, innerHeight) - Math.max(rect.top, innerHeight - height), over = Math.min(rect.bottom, height) - Math.max(rect.top, 0);
      const above = !beside && under > Math.max(0, over);
      const from = Math.max(EDGE / 2, rect.top - EDGE, above ? height - EDGE : 0), limit = above || beside ? innerHeight - EDGE / 2 : innerHeight - height, start = Math.max(EDGE / 2, rect.left - EDGE);
      const next = { top: Math.round(from), left: Math.round(start), width: Math.round(Math.min(innerWidth - EDGE / 2, rect.right + EDGE) - start), height: Math.round(Math.min(limit, rect.bottom + EDGE) - from) };
      setSide(above ? 'is-top' : left ? 'is-left' : '');
      setBox(current => (current && (Object.keys(next) as (keyof Box)[]).every(key => current[key] === next[key]) ? current : next));
    };
    place();
    return () => cancelAnimationFrame(frame);
  }, [here, step]);

  const close = useCallback((finished: boolean) => {
    const key = tourKey(getCurrentUser()?.id ?? '');
    try { if (finished || never) localStorage.setItem(key, '1'); else localStorage.removeItem(key); } catch { /* It is offered again next time. */ }
    onClose();
    if (window.location.pathname !== '/home') router.push('/home');
    else document.querySelector('.home-content')?.scrollTo(0, 0); // a step may have scrolled it
  }, [never, onClose, router]);
  const next = () => { if (last) close(true); else setIndex(index + 1); };
  const previous = () => setIndex(Math.max(0, index - 1));

  return <dialog ref={dialog} className={`tour${box ? ' has-target' : ''} ${side}`} aria-labelledby="tour-title"
    onCancel={event => { event.preventDefault(); previous(); }} onClose={event => { const element = event.currentTarget; if (element.isConnected && !element.open) element.showModal(); }}
    onKeyDown={event => { if (event.target instanceof HTMLInputElement) return; if (event.key === 'ArrowRight') next(); if (event.key === 'ArrowLeft') previous(); }}>
    {box && <div key={step.id} className="tour-light" style={box} aria-hidden="true"/>}
    <div ref={card} className="tour-card">
      <div className="tour-top">
        <p>{index + 1} of {TOUR.length}</p>
        {index > 0 && !last && <button type="button" className="k-text" onClick={() => close(false)}>Skip tour</button>}
      </div>
      <div className="k-track" aria-hidden="true"><span style={{ width: `${(index + 1) / TOUR.length * 100}%` }}/></div>
      <div className="tour-body" key={step.id}>
        <h2 id="tour-title" ref={heading} tabIndex={-1}>{step.title}</h2>
        <p>{step.text}</p>
      </div>
      {!last && <label className="tour-never"><input type="checkbox" checked={never} onChange={event => setNever(event.target.checked)}/><span>Don&apos;t show this again</span></label>}
      <div className="tour-buttons">
        {index > 0 && <button type="button" className="pq-button" onClick={previous}>Previous</button>}
        <button type="button" className="pq-button is-primary" onClick={next}>{last ? 'Finish' : 'Next'}</button>
      </div>
    </div>
  </dialog>;
}
