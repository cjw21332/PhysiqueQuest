'use client';
import { useEffect, useState } from 'react';
import { EarlyAccessButton } from './EarlyAccess';

const links = [['#tour', 'App tour'], ['#features', 'Features'], ['#install', 'How it works'], ['#faq', 'FAQ']] as const;

/** Floating glass nav. The brand scrolls to the top and strips any #hash, so the URL stays the bare origin. */
export default function Nav() {
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const toTop = (e: React.MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault();
    setOpen(false);
    // No explicit behavior: the CSS scroll-behavior (and its reduced-motion override) decides.
    window.scrollTo({ top: 0 });
    history.replaceState(null, '', location.pathname + location.search);
  };

  return (
    <header className={`pq-nav-wrap${scrolled ? ' is-scrolled' : ''}${open ? ' is-open' : ''}`}>
      <nav className="pq-nav pq-glass" aria-label="Main">
        <a href="/" className="pq-brand" onClick={toTop} aria-label="PhysiqueQuest, back to top">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/physiquequest-icon.png" alt="" width={32} height={32} />
          <span>PhysiqueQuest</span>
        </a>
        <div className="pq-nav-links" id="pq-menu">
          {links.map(([href, label]) => <a key={href} href={href} onClick={() => setOpen(false)}>{label}</a>)}
          <EarlyAccessButton kind="menu" label="Get early access" onClick={() => setOpen(false)} />
        </div>
        <EarlyAccessButton kind="nav" label="Early access" />
        <button type="button" className="pq-menu-btn" aria-expanded={open} aria-controls="pq-menu" aria-label={open ? 'Close menu' : 'Open menu'}
          onClick={() => setOpen(o => !o)}>
          <i /><i />
        </button>
      </nav>
    </header>
  );
}
