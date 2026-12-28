'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { api, getApiBaseUrl } from '../lib/api';
import { session } from '../lib/session';
import { DATA_CHANGE_EVENT } from '../lib/dataChanges.mjs';
import type { ActivityBadge } from '../hooks/useActivity';
import { buildBadgeCollection } from '../sections/Quests Section/badgeProgress';
import BadgeCrest from '../sections/Quests Section/BadgeCrest';
import { badgeMeta } from '../sections/Quests Section/badgeCatalog';
import { badgeCard, familyOf } from '../lib/shareCard';
import { Icon } from '../sections/Home/icons';
import ShareSheet from './ShareSheet';
import { useDarkTop } from './useDarkTop';
import './badgeCelebrations.css';

type Snapshot = { known: Record<string, boolean>; announced: string[]; pending: string[] };
const emptySnapshot = (): Snapshot => ({ known: {}, announced: [], pending: [] });

/** `hold` keeps a new badge waiting while a scan or workout is on screen. `offline` stops the checks for new badges; sharing one that is already earned still works. */
export default function BadgeCelebrations({ offline = false, hold = false }: { offline?: boolean; hold?: boolean }) {
  const [queue, setQueue] = useState<ActivityBadge[]>([]);
  const [next, setNext] = useState<Record<string, string>>({});
  const [replay, setReplay] = useState<ActivityBadge | null>(null);
  const [sharing, setSharing] = useState(false);
  const dialogRef = useRef<HTMLElement>(null);
  const snapshotRef = useRef<Snapshot | null>(null);
  const ownerRef = useRef('');
  const sequence = useRef(0);

  const check = useCallback(async () => {
    const owner = session.current(getApiBaseUrl());
    if (!owner?.id || !owner.token || document.visibilityState !== 'visible') return;
    const scope = `${getApiBaseUrl()}:${owner.id}`;
    const key = `pq-badge-celebrations:${scope}`;
    const generation = ++sequence.current;
    const [activity, profile, ranking, workouts, summary, nutrition] = await Promise.allSettled([api.getActivity(), api.getProfile(), api.getLeaderboard('all'), api.getAllWorkouts(), api.getWorkoutSummary(), api.getNutrition()]);
    if (generation !== sequence.current || session.current(getApiBaseUrl())?.id !== owner.id || activity.status !== 'fulfilled' || profile.status !== 'fulfilled') return;
    const record = activity.value;
    const rankingValue = ranking.status === 'fulfilled' && ranking.value?.self && Number.isFinite(ranking.value.self.rank) && Number.isFinite(ranking.value.self.points) ? ranking.value : null;
    const summaryValue = summary.status === 'fulfilled' && Array.isArray(summary.value?.trainingDates) && Array.isArray(summary.value?.personalRecords) ? summary.value : null;
    const nutritionValue = nutrition.status === 'fulfilled' && Array.isArray(nutrition.value?.meals) && Array.isArray(nutrition.value?.water) ? nutrition.value : null;
    const badges = buildBadgeCollection({ activity: record.state, saved: record.badges ?? [], profile: profile.value, ranking: rankingValue, workouts: workouts.status === 'fulfilled' && Array.isArray(workouts.value) ? workouts.value : null, summary: summaryValue, nutrition: nutritionValue });
    let snapshot = snapshotRef.current;
    if (ownerRef.current !== scope || !snapshot) {
      ownerRef.current = scope;
      try { const stored = JSON.parse(localStorage.getItem(key) || 'null'); snapshot = stored && typeof stored.known === 'object' && Array.isArray(stored.announced) && Array.isArray(stored.pending) ? stored : emptySnapshot(); } catch { snapshot = emptySnapshot(); }
    }
    const announced = new Set(snapshot!.announced), pending = new Set(snapshot!.pending);
    for (const badge of badges) {
      if (badge.available === false) continue;
      const wasKnown = Object.hasOwn(snapshot!.known, badge.id);
      if (wasKnown && !snapshot!.known[badge.id] && badge.earned && !announced.has(badge.id)) pending.add(badge.id);
      snapshot!.known[badge.id] = badge.earned;
    }
    snapshot!.pending = [...pending];
    snapshotRef.current = snapshot;
    try { localStorage.setItem(key, JSON.stringify(snapshot)); } catch { /* Keep this session's queue in memory. */ }
    // The next unearned milestone of each badge's own series; the collection lists a series in order.
    const series = (id: string) => id.startsWith('level-') ? 'level' : id === 'first-workout' ? 'workouts' : id.replace(/-\d+$/, '');
    setNext(Object.fromEntries(badges.flatMap((badge, i) => { const after = badges.slice(i + 1).find(item => series(item.id) === series(badge.id) && !item.earned && item.available !== false); return after ? [[badge.id, after.title]] : []; })));
    setQueue(snapshot!.pending.map(id => badges.find(badge => badge.id === id && badge.earned && badge.available !== false)).filter((badge): badge is ActivityBadge => Boolean(badge)));
  }, []);

  useEffect(() => {
    if (offline) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => { clearTimeout(timer); timer = setTimeout(() => { void check(); }, 300); };
    refresh();
    window.addEventListener(DATA_CHANGE_EVENT, refresh);
    window.addEventListener('focus', refresh);
    window.addEventListener('online', refresh);
    document.addEventListener('visibilitychange', refresh);
    const interval = setInterval(refresh, 60000);
    return () => { sequence.current++; clearTimeout(timer); clearInterval(interval); window.removeEventListener(DATA_CHANGE_EVENT, refresh); window.removeEventListener('focus', refresh); window.removeEventListener('online', refresh); document.removeEventListener('visibilitychange', refresh); };
  }, [check, offline]);

  useEffect(() => {
    const open = (event: Event) => {
      const requested = (event as CustomEvent<ActivityBadge>).detail;
      if (requested?.earned && requested.available !== false && typeof requested.id === 'string') setReplay(requested);
    };
    window.addEventListener('physiquequest:show-badge-card', open);
    return () => window.removeEventListener('physiquequest:show-badge-card', open);
  }, []);

  const badge = queue[0];
  /** Marks the badge on screen as seen, or every waiting one. */
  const dismiss = (all = false) => {
    if (!badge || !snapshotRef.current) return;
    const snapshot = snapshotRef.current, seen = all ? queue.map(item => item.id) : [badge.id];
    snapshot.pending = snapshot.pending.filter(id => !seen.includes(id));
    snapshot.announced = [...new Set([...snapshot.announced, ...seen])];
    try { localStorage.setItem(`pq-badge-celebrations:${ownerRef.current}`, JSON.stringify(snapshot)); } catch {}
    setQueue(current => current.filter(item => !seen.includes(item.id)));
  };
  const open = Boolean(badge) && !replay && !hold;
  // Light clock over the badge colour; closing hands the status bar back to the page underneath (its band, if it has one).
  useDarkTop(open ? true : undefined);
  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialogRef.current?.querySelector<HTMLButtonElement>('button')?.focus();
    const handler = (event: KeyboardEvent) => {
      if (sharing) return;
      if (event.key === 'Escape') { dismiss(true); return; }
      if (event.key !== 'Tab') return;
      const buttons = [...(dialogRef.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? [])];
      if (!buttons.length) return;
      if (event.shiftKey && document.activeElement === buttons[0]) { event.preventDefault(); buttons[buttons.length - 1].focus(); }
      else if (!event.shiftKey && document.activeElement === buttons[buttons.length - 1]) { event.preventDefault(); buttons[0].focus(); }
    };
    document.addEventListener('keydown', handler);
    return () => { document.removeEventListener('keydown', handler); previous?.focus(); };
  // Re-establish focus only when a different badge opens.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [badge?.id, open, sharing]);

  const share = (item: ActivityBadge, onClose: () => void) => <ShareSheet title={item.title} fileName={`PhysiqueQuest-${item.id}`} draw={format => badgeCard(item.id, item.title, format)} onClose={onClose}/>;
  // Asked for from the vault: the badge is already known, so go straight to the image.
  if (replay) return share(replay, () => setReplay(null));
  if (!badge || hold) return null;
  const { feat } = badgeMeta(badge.id), family = familyOf(badge.id), more = queue.length - 1;
  return <>
    <section ref={dialogRef} className="badge-celebration" style={{ background: `radial-gradient(circle at 50% 34%, ${family.glow}, ${family.ground} 46%, ${family.deep})`, '--ground': family.ground } as React.CSSProperties} role="dialog" aria-modal="true" aria-labelledby="badge-celebration-title" aria-describedby="badge-celebration-description">
      <button className="badge-celebration-close" type="button" aria-label={more ? 'Close all new badges' : 'Close badge'} onClick={() => dismiss(true)}><Icon name="close" size={24}/></button>
      <div className="badge-celebration-body" key={badge.id}>
        <div className="badge-celebration-medal"><BadgeCrest id={badge.id} earned size={300}/></div>
        <h2 id="badge-celebration-title">{badge.title}</h2>
        <p id="badge-celebration-description">{feat}.</p>
      </div>
      <div className="badge-celebration-actions">
        <button type="button" className="pq-button is-primary" onClick={() => setSharing(true)}><Icon name="share" size={19}/> Share</button>
        {more > 0 && <button type="button" className="pq-button" onClick={() => dismiss()}>Next badge ({more} more)</button>}
        {next[badge.id] && <p className="badge-celebration-next">Next: {next[badge.id]}</p>}
      </div>
    </section>
    {sharing && share(badge, () => setSharing(false))}
  </>;
}
