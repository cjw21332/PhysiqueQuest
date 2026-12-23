'use client';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Icon as AppIcon } from '../../sections/Home/icons';

export function Icon({ name, size = 18 }: { name: string; size?: number }) {
  return <span className="adm-icon" aria-hidden="true"><AppIcon name={name} size={size}/></span>;
}

export function Stars({ value }: { value: number }) {
  return <span className="adm-stars" role="img" aria-label={`${value} out of 5`}>{[1, 2, 3, 4, 5].map(star => <AppIcon key={star} name="rating" size={14} weight={star <= value ? 'fill' : 'regular'}/>)}</span>;
}

export const errorText = (error: unknown, fallback: string) => error instanceof Error && error.message ? error.message : fallback;

/** Loads one API resource and exposes loading, error and a manual reload. */
export function useAdminData<T>(load: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let active = true;
    setLoading(true); setError('');
    load().then(value => { if (active) setData(value); })
      .catch(e => { if (active) setError(errorText(e, 'Could not load this data. Try again.')); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);
  return { data, error, loading, reload: () => setTick(value => value + 1) };
}

export function PageHeader({ title, subtitle, children }: { title: string; subtitle?: string; children?: ReactNode }) {
  return <header className="adm-page-head">
    <div><h1>{title}</h1>{subtitle && <p className="adm-sub">{subtitle}</p>}</div>
    {children && <div className="adm-page-actions">{children}</div>}
  </header>;
}

export function Stat({ label, value, note, tone }: { label: string; value: ReactNode; note: string; tone?: 'accent' | 'cyan' | 'violet' | 'amber' | 'red' }) {
  return <div className={`adm-stat ${tone ? `tone-${tone}` : ''}`}>
    <span className="adm-stat-label">{label}</span>
    <strong className="adm-stat-value">{value}</strong>
    <span className="adm-stat-note">{note}</span>
  </div>;
}

export function Card({ title, action, children, className = '' }: { title?: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return <section className={`adm-card ${className}`}>
    {(title || action) && <div className="adm-card-head"><div>{title && <h2>{title}</h2>}</div>{action}</div>}
    {children}
  </section>;
}

export function State({ loading, error, empty, onRetry, children }: { loading: boolean; error: string; empty?: boolean | string; onRetry?: () => void; children?: ReactNode }) {
  if (error) return <div className="adm-state adm-state-error" role="alert"><Icon name="alert" /><span>{error}</span>{onRetry && <button type="button" className="adm-btn adm-btn-ghost" onClick={onRetry}>Retry</button>}</div>;
  if (loading) return <div className="adm-state" role="status"><span className="adm-spinner" aria-hidden="true" />Loading…</div>;
  if (empty) return <div className="adm-state">{typeof empty === 'string' ? empty : 'Nothing to show yet.'}</div>;
  return <>{children}</>;
}

export function Segmented<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: [T, string][]; onChange: (value: T) => void }) {
  return <div className="adm-segmented" role="radiogroup" aria-label={label}>
    {options.map(([key, text]) => <button key={key} type="button" role="radio" aria-checked={value === key} className={value === key ? 'is-on' : ''} onClick={() => onChange(key)}>{text}</button>)}
  </div>;
}

export function SearchBox({ value, onChange, label, placeholder, disabled }: { value: string; onChange: (value: string) => void; label: string; placeholder: string; disabled?: boolean }) {
  return <label className="adm-search"><Icon name="search" size={16} /><span className="adm-sr">{label}</span><input type="search" disabled={disabled} value={value} maxLength={100} placeholder={placeholder} onChange={e => onChange(e.target.value)} /></label>;
}

export function Pagination({ page, pageSize, total, onPage }: { page: number; pageSize: number; total: number; onPage: (page: number) => void }) {
  const last = Math.max(1, Math.ceil(total / pageSize));
  const first = total ? (page - 1) * pageSize + 1 : 0;
  return <nav className="adm-pagination" aria-label="Pagination">
    <span>{first}–{Math.min(total, page * pageSize)} of {total}</span>
    <button type="button" className="adm-btn adm-btn-ghost adm-btn-icon" aria-label="Previous page" disabled={page <= 1} onClick={() => onPage(page - 1)}><Icon name="left" size={16} /></button>
    <span>Page {page} / {last}</span>
    <button type="button" className="adm-btn adm-btn-ghost adm-btn-icon" aria-label="Next page" disabled={page >= last} onClick={() => onPage(page + 1)}><Icon name="right" size={16} /></button>
  </nav>;
}

/** A panel from the right for one person or one question. Escape, the backdrop and Close all leave it. */
export function Drawer({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const dialog = ref.current; dialog?.showModal(); return () => dialog?.close(); }, []);
  return <dialog ref={ref} className="adm-drawer" aria-label={title} onCancel={event => { event.preventDefault(); onClose(); }} onClick={event => { if (event.target === ref.current) onClose(); }}>
    <div className="adm-drawer-body">
      <button type="button" className="adm-btn adm-btn-ghost adm-btn-icon adm-drawer-close" onClick={onClose} aria-label="Close"><Icon name="close" /></button>
      {children}
    </div>
  </dialog>;
}

/** Asks before something that reaches a person or cannot simply be undone. */
export function Confirm({ title, action, danger, busy, onConfirm, onClose, children }: { title: string; action: string; danger?: boolean; busy?: boolean; onConfirm: () => void; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const dialog = ref.current; dialog?.showModal(); return () => dialog?.close(); }, []);
  return <dialog ref={ref} className="adm-confirm" aria-label={title} onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}>
    <h2>{title}</h2>
    <div className="adm-confirm-text">{children}</div>
    <div className="adm-confirm-actions">
      <button type="button" className="adm-btn adm-btn-ghost" disabled={busy} onClick={onClose}>Keep as it is</button>
      <button type="button" className={`adm-btn ${danger ? 'adm-btn-danger' : 'adm-btn-primary'}`} disabled={busy} onClick={onConfirm}>{busy ? 'Working…' : action}</button>
    </div>
  </dialog>;
}

/** How long ago, in the largest whole unit: "today", "3 days", "2 months". */
export function since(value?: string | null) {
  if (!value) return '';
  const days = Math.max(0, Math.floor((Date.now() - new Date(value).getTime()) / 86_400_000));
  const say = (n: number, unit: string) => `${n} ${unit}${n === 1 ? '' : 's'}`;
  return days < 1 ? 'today' : days < 14 ? say(days, 'day') : days < 60 ? say(Math.floor(days / 7), 'week') : say(Math.floor(days / 30), 'month');
}

/** Horizontal bars, each scaled to the largest value in the list. */
export function BarList({ rows, unit, tone = 'accent' }: { rows: { label: string; value: number }[]; unit: string; tone?: string }) {
  const max = Math.max(1, ...rows.map(row => row.value));
  return <ol className="adm-barlist">
    {rows.map((row, index) => <li key={`${row.label}-${index}`}>
      <span className="adm-barlist-rank">{String(index + 1).padStart(2, '0')}</span>
      <span className="adm-barlist-label" title={row.label}>{row.label}</span>
      <span className="adm-barlist-track"><span className={`adm-barlist-fill tone-${tone}`} style={{ width: `${(row.value / max) * 100}%` }} /></span>
      <span className="adm-barlist-value">{row.value.toLocaleString()} <small>{unit}</small></span>
    </li>)}
  </ol>;
}

export const formatDate = (value?: string | null, withTime = false) => value ? new Date(value).toLocaleString(undefined, withTime ? { dateStyle: 'medium', timeStyle: 'short' } : { dateStyle: 'medium' }) : '—';
/** Member avatar: their profile photo when they have one, otherwise initials. */
export function Avatar({ name, photo, large = false }: { name: string; photo?: string | null; large?: boolean }) {
  const [failed, setFailed] = useState(false);
  const className = `adm-avatar${large ? ' adm-avatar-lg' : ''}`;
  // eslint-disable-next-line @next/next/no-img-element -- data URLs from the API, not optimisable assets
  if (photo && !failed) return <img className={`${className} adm-avatar-photo`} src={photo} alt={`${name}'s profile photo`} onError={() => setFailed(true)} />;
  return <span className={className} aria-hidden="true">{initials(name)}</span>;
}

export const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]?.toUpperCase()).join('') || '?';
export const humanize = (value: string) => { const words = value.replaceAll('_', ' ').replaceAll('-', ' '); return words.charAt(0).toUpperCase() + words.slice(1); };
export const platformName = (value?: string | null) => value ? ({ android: 'Android', ios: 'iOS', web: 'Web' })[value] ?? value : 'Unknown platform';
