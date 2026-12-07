'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { api, type CoachPlanRecord, type ExerciseRecord } from '../../lib/api';
import { readPersonalExercises } from '../../lib/personalExercises';
import { titleCase } from '../../lib/titleCase';
import { useCoachPlan } from '../../hooks/useCoachPlan';
import { Icon } from '../Home/icons';

export type PickedExercise = { _id: string; name: string; equipment: string; prescription?: string };
type Row = PickedExercise & { muscle: string; days: string[]; mine: boolean };

const nameKey = (name: string) => name.toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** Exercises from the weekly plan and My exercises, one row per name, with the weekdays each one is trained. */
export function splitExercises(plan: Pick<CoachPlanRecord, 'days'> | null, personal: { _id: string; name: string; targetMuscle: string; equipment: string }[]): Row[] {
  const rows = new Map<string, Row>();
  for (const day of plan?.days ?? []) {
    if (!day.isWorkoutDay) continue;
    for (const item of day.exercises) {
      const key = nameKey(item.name);
      if (!key) continue;
      const row = rows.get(key);
      if (row) { if (!row.days.includes(day.label)) row.days.push(day.label); continue; }
      rows.set(key, { _id: item.exerciseId, name: item.name, equipment: item.equipment ?? '', muscle: item.targetMuscle || item.group || '', prescription: item.prescription, days: [day.label], mine: false });
    }
  }
  for (const item of personal) {
    const key = nameKey(item.name);
    if (key && !rows.has(key)) rows.set(key, { _id: item._id, name: item.name, equipment: item.equipment, muscle: item.targetMuscle, days: [], mine: true });
  }
  return [...rows.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export default function ExercisePicker({ busy, error, excluded, onPick, onClose }: {
  busy: boolean; error: string; excluded: { exerciseId: string; name: string }[];
  onPick: (exercise: PickedExercise) => void; onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const { plan, loading: planLoading } = useCoachPlan();
  const [personal] = useState(() => { try { return readPersonalExercises(); } catch { return []; } });
  const [query, setQuery] = useState('');
  const [items, setItems] = useState<ExerciseRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchError, setSearchError] = useState('');
  const [retry, setRetry] = useState(0);
  useEffect(() => { const opener = document.activeElement as HTMLElement; dialog.current?.showModal(); return () => { dialog.current?.close(); opener?.focus(); }; }, []);
  useEffect(() => {
    let active = true; setLoading(true);
    const timer = setTimeout(() => { void api.getExercises({ search: query, limit: 20 }).then(result => { if (active) { setItems(result.items); setSearchError(''); } }).catch(() => { if (active) setSearchError('Could not load the exercise library. Check your connection.'); }).finally(() => { if (active) setLoading(false); }); }, 250);
    return () => { active = false; clearTimeout(timer); };
  }, [query, retry]);

  const taken = useMemo(() => ({ ids: new Set(excluded.map(row => row.exerciseId)), names: new Set(excluded.map(row => nameKey(row.name))) }), [excluded]);
  const available = (id: string, name: string) => !taken.ids.has(id) && !taken.names.has(nameKey(name));
  const search = nameKey(query);
  const split = useMemo(() => splitExercises(plan, personal), [plan, personal]);
  const mine = split.filter(row => available(row._id, row.name) && (!search || nameKey(`${row.name} ${row.muscle} ${row.equipment}`).includes(search)));
  const mineKeys = new Set(split.map(row => nameKey(row.name)));
  const library = items.filter(item => available(item._id, item.name) && !mineKeys.has(nameKey(item.name)));

  const pick = (row: PickedExercise) => { if (!busy) onPick(row); };
  return <dialog ref={dialog} className="exercise-picker" aria-labelledby="exercise-picker-title" onCancel={event => { event.preventDefault(); if (!busy) onClose(); }} onClick={event => { if (event.target === dialog.current && !busy) onClose(); }}>
    <div className="xp-sheet">
      <span className="xp-grip" aria-hidden="true"/>
      <header className="xp-head"><h2 id="exercise-picker-title">Replace exercise</h2><button type="button" className="xp-close" disabled={busy} onClick={onClose} aria-label="Close exercise picker"><Icon name="close" size={20}/></button></header>
      <label className="xp-search"><Icon name="search" size={18}/><span className="visually-hidden">Find an exercise</span><input autoFocus type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search exercises, muscles or equipment"/></label>
      <p className="xp-help">The replacement starts with fresh sets. Logged exercises stay in your workout.</p>
      <div className="xp-scroll">
        <section aria-labelledby="xp-mine-title">
          <h3 id="xp-mine-title" className="xp-group">Your weekly split<span>{mine.length}</span></h3>
          {planLoading && !plan ? <p className="xp-note" role="status">Loading your plan…</p>
            : mine.length ? <ul className="xp-list">{mine.map(row => <li key={row._id}><button type="button" disabled={busy} onClick={() => pick(row)}>
              <span className="xp-text"><strong>{titleCase(row.name)}</strong><small>{[row.muscle, row.equipment].filter(Boolean).map(titleCase).join(' · ') || 'Exercise'}</small></span>
              <span className="xp-tags">{row.mine ? <span className="xp-tag is-mine">My exercise</span> : row.days.map(day => <span key={day} className="xp-tag">{day}</span>)}</span>
            </button></li>)}</ul>
            : <p className="xp-note">{search ? 'No match in your split.' : 'No other exercises in your weekly plan yet.'}</p>}
        </section>
        <section aria-labelledby="xp-library-title">
          <h3 id="xp-library-title" className="xp-group">Exercise library{!loading && <span>{library.length}</span>}</h3>
          {loading ? <p className="xp-note" role="status">Loading exercises…</p>
            : library.length ? <ul className="xp-list">{library.map(item => <li key={item._id}><button type="button" disabled={busy} onClick={() => pick({ _id: item._id, name: item.name, equipment: item.equipment || item.equipments?.join(', ') || '' })}>
              <span className="xp-text"><strong>{titleCase(item.name)}</strong><small>{titleCase(item.equipment || item.equipments?.join(', ') || '') || 'Exercise'}</small></span>
            </button></li>)}</ul>
            : !searchError && <p className="xp-note">No exercises found. Try another name.</p>}
          {searchError && <p className="xp-note is-error" role="alert">{searchError} <button type="button" className="xp-retry" onClick={() => setRetry(value => value + 1)}>Retry</button></p>}
        </section>
      </div>
      {error && <p className="xp-note is-error" role="alert">{error}</p>}
    </div>
  </dialog>;
}
