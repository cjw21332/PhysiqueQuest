'use client';

import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { api, type CoachPlanRecord, type ExerciseRecord } from '../../lib/api';
import { readPersonalExercises } from '../../lib/personalExercises';
import { titleCase } from '../../lib/titleCase';
import { soreReportFor } from '../../lib/soreAreas';
import { useCoachPlan } from '../../hooks/useCoachPlan';
import { useSoreReports } from '../../hooks/useSoreReports';
import { fineLabel } from './PainSheet';
import { muscleLabel } from './programModel';
import { equipmentLabel } from '../../lib/equipment';
import { Icon } from '../Home/icons';
import './library.css';

export type PickedExercise = { _id: string; name: string; equipment: string; prescription?: string };
type Row = PickedExercise & { muscle: string; group: string; days: string[]; mine: boolean };

const nameKey = (name: string) => name.toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const GROUPS = ['Chest', 'Back', 'Shoulders', 'Arms', 'Legs', 'Core', 'Full body'] as const;
/** Coarse muscle group for the filter chips; anything unrecognised stays out of the chips but still shows under All. */
export function muscleGroup(muscle: string) {
  const text = muscle.toLowerCase();
  if (/chest|pec/.test(text)) return 'Chest';
  if (/back|lat|trap|rhomboid|spine/.test(text)) return 'Back';
  if (/shoulder|delt/.test(text)) return 'Shoulders';
  if (/bicep|tricep|forearm|arm|brachi/.test(text)) return 'Arms';
  if (/quad|hamstring|glute|calf|calves|leg|adductor|abductor|hip/.test(text)) return 'Legs';
  if (/core|ab|oblique|waist/.test(text)) return 'Core';
  if (/full|cardio/.test(text)) return 'Full body';
  return '';
}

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
      const muscle = item.targetMuscle || item.group || '';
      rows.set(key, { _id: item.exerciseId, name: item.name, equipment: item.equipment ?? '', muscle, group: muscleGroup(`${muscle} ${item.group ?? ''}`), prescription: item.prescription, days: [day.label], mine: false });
    }
  }
  for (const item of personal) {
    const key = nameKey(item.name);
    if (key && !rows.has(key)) rows.set(key, { _id: item._id, name: item.name, equipment: item.equipment, muscle: item.targetMuscle, group: muscleGroup(item.targetMuscle), days: [], mine: true });
  }
  return [...rows.values()].sort((a, b) => a.name.localeCompare(b.name));
}

const libraryMuscle = (item: ExerciseRecord) => item.targetMuscle || item.targetMuscles?.[0] || item.group || item.bodyParts?.[0] || '';
const subtitle = (muscle?: string, equipment?: string) => [muscle && muscleLabel(muscle), equipment && equipmentLabel(titleCase(equipment))].filter(Boolean).join(' · ') || 'Exercise';

/**
 * Replace or add an exercise: your weekly split first (same muscle on top), then the library. Tapping a row selects it;
 * the footer button confirms, so a tap while scrolling never swaps an exercise by accident.
 */
export default function ExercisePicker({ busy, error, excluded, replacing, identify = false, onPick, onClose }: {
  busy: boolean; error: string; excluded: { exerciseId: string; name: string }[]; replacing?: { exerciseId: string; name: string };
  /** Naming the exercise in a video, not changing a workout. */ identify?: boolean;
  onPick: (exercise: PickedExercise) => void; onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const { plan, loading: planLoading } = useCoachPlan();
  const [personal] = useState(() => { try { return readPersonalExercises(); } catch { return []; } });
  const sore = useSoreReports();
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState('All');
  const [selected, setSelected] = useState<PickedExercise | null>(null);
  const [items, setItems] = useState<ExerciseRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchError, setSearchError] = useState('');
  const [retry, setRetry] = useState(0);
  /** Sore areas hide the exercises that load them, so more are asked for. Naming a video never hides anything. */
  const avoiding = !identify && sore.reports.length > 0;
  // No autofocus on the search: on phones it would open the keyboard over the list. showModal focuses the close button.
  useEffect(() => { const opener = document.activeElement as HTMLElement; dialog.current?.showModal(); return () => { dialog.current?.close(); opener?.focus(); }; }, []);
  useEffect(() => {
    let active = true; setLoading(true);
    const timer = setTimeout(() => { void api.getExercises({ search: query, limit: avoiding ? 100 : 30 }).then(result => { if (active) { setItems(result.items); setSearchError(''); } }).catch(() => { if (active) setSearchError('Could not load the exercise library. Check your connection.'); }).finally(() => { if (active) setLoading(false); }); }, 250);
    return () => { active = false; clearTimeout(timer); };
  }, [query, retry, avoiding]);

  const split = useMemo(() => splitExercises(plan, personal), [plan, personal]);
  const current = replacing && split.find(row => row._id === replacing.exerciseId || nameKey(row.name) === nameKey(replacing.name));
  const sameGroup = current?.group || '';
  const sameMuscle = current?.muscle ? nameKey(current.muscle) : '';
  // Exact muscle first (tagged), then the same area (e.g. other arm exercises), then the rest.
  const closeness = (row: Row) => sameMuscle && nameKey(row.muscle) === sameMuscle ? 2 : sameGroup && row.group === sameGroup ? 1 : 0;
  const taken = useMemo(() => ({ ids: new Set(excluded.map(row => row.exerciseId)), names: new Set(excluded.map(row => nameKey(row.name))) }), [excluded]);
  const available = (id: string, name: string, muscle: string) => !taken.ids.has(id) && !taken.names.has(nameKey(name)) && !(avoiding && soreReportFor({ name, muscle }, sore.reports));
  const search = nameKey(query);
  const inGroup = (rowGroup: string) => group === 'All' || rowGroup === group;
  const mine = split.filter(row => available(row._id, row.name, row.muscle) && inGroup(row.group) && (!search || nameKey(`${row.name} ${row.muscle} ${row.equipment}`).includes(search)))
    .sort((a, b) => closeness(b) - closeness(a));
  const mineKeys = new Set(split.map(row => nameKey(row.name)));
  const library = items.filter(item => available(item._id, item.name, libraryMuscle(item)) && !mineKeys.has(nameKey(item.name)) && inGroup(muscleGroup(libraryMuscle(item))));
  const groups = GROUPS.filter(name => split.some(row => row.group === name) || items.some(item => muscleGroup(libraryMuscle(item)) === name));
  const filtered = !!search || group !== 'All';
  const reset = () => { setQuery(''); setGroup('All'); searchInput.current?.focus(); };
  const total = mine.length + library.length;

  const row = (item: PickedExercise, title: string, sub: string, tags: React.ReactNode) => {
    const on = selected?._id === item._id;
    return <li key={item._id}><button type="button" className="k-row" aria-pressed={on} disabled={busy} onClick={() => setSelected(on ? null : item)}>
      <span className="k-grow"><strong>{title}</strong> <small>{sub}</small> {tags && <small>{tags}</small>}</span>
      <span className="k-tick" aria-hidden="true">{on && <Icon name="check" size={16}/>}</span>
    </button></li>;
  };

  return <dialog ref={dialog} className="exercise-picker" aria-labelledby="exercise-picker-title" aria-describedby="exercise-picker-sub" onCancel={event => { event.preventDefault(); if (!busy) onClose(); }} onClick={event => { if (event.target === dialog.current && !busy) onClose(); }}>
    <div className="lx-pick">
      <header className="lx-pick-head">
        <div><h2 id="exercise-picker-title">{identify ? 'Which exercise is this?' : replacing ? 'Replace exercise' : 'Add exercise'}</h2><p id="exercise-picker-sub">{identify ? 'Pick the one in your video.' : replacing ? <>Swapping out <b>{titleCase(replacing.name)}</b>. The new one starts with fresh sets.</> : 'It goes to the end of this workout.'}</p></div>
        <button type="button" className="k-icon" disabled={busy} onClick={onClose} aria-label="Close exercise picker"><Icon name="close" size={20}/></button>
      </header>
      <div className="lx-search">
        <Icon name="search" size={18}/>
        <label htmlFor="exercise-picker-search" className="visually-hidden">Search exercises</label>
        <input className="k-input" id="exercise-picker-search" ref={searchInput} type="search" enterKeyHint="search" autoComplete="off" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search exercises"/>
        {query && <button type="button" className="k-icon" onClick={() => { setQuery(''); searchInput.current?.focus(); }} aria-label="Clear search"><Icon name="close" size={16}/></button>}
      </div>
      {groups.length > 0 && <div className="k-chips is-scroll" role="group" aria-label="Filter by muscle group">{['All', ...groups].map(name => <button key={name} type="button" className="k-chip" aria-pressed={group === name} onClick={() => setGroup(name)}>{name}</button>)}</div>}
      <p className="visually-hidden" aria-live="polite">{loading && planLoading ? 'Loading exercises' : `${total} ${total === 1 ? 'exercise' : 'exercises'} shown`}</p>
      <div className="lx-pick-scroll">
        {avoiding && <div className="lx-pick-note"><p>Exercises that may load a sore spot are hidden.</p>{sore.reports.filter((report, index, all) => report.area === 'Somewhere else' || all.findIndex(row => row.area === report.area) === index).map(report => <button key={`${report.area}:${report.exercise}`} type="button" className="k-text" onClick={() => sore.fine(report)}>{fineLabel(report)}</button>)}</div>}
        <section aria-labelledby="xp-mine-title">
          <h3 id="xp-mine-title">Your weekly split<span>{mine.length}</span></h3>
          {planLoading && !plan ? <ul className="lx-list" aria-hidden="true">{[0, 1, 2].map(index => <li key={index}><span className="k-skel lx-gap"/></li>)}</ul>
            : mine.length ? <ul className="lx-list">{mine.map(item => row(item, titleCase(item.name), subtitle(item.muscle, item.equipment), <>
              {closeness(item) === 2 && <><span className="is-match">Same muscle</span> </>}
              {item.mine ? <span>My exercise</span> : item.days.map(day => <Fragment key={day}><span className="is-day">{day}</span> </Fragment>)}
            </>))}</ul>
            : <p className="lx-pick-note">{filtered ? 'No match in your split.' : 'No other exercises in your weekly plan yet.'}</p>}
        </section>
        <section aria-labelledby="xp-library-title">
          <h3 id="xp-library-title">Exercise library{!loading && <span>{library.length}</span>}</h3>
          {loading ? <ul className="lx-list" aria-hidden="true">{[0, 1, 2, 3].map(index => <li key={index}><span className="k-skel lx-gap"/></li>)}</ul>
            : library.length ? <ul className="lx-list">{library.map(item => row({ _id: item._id, name: item.name, equipment: item.equipment || item.equipments?.join(', ') || '' }, titleCase(item.name), subtitle(libraryMuscle(item), item.equipment || item.equipments?.join(', ')), null))}</ul>
            : !searchError && <p className="lx-pick-note">No exercises found.{filtered && <> <button type="button" className="k-text" onClick={reset}>Clear search and filter</button></>}</p>}
          {searchError && <p className="lx-pick-note is-error" role="alert">{searchError} <button type="button" className="k-text" onClick={() => setRetry(value => value + 1)}>Try again</button></p>}
        </section>
      </div>
      <footer className="lx-pick-foot">
        {error && <p className="lx-pick-note is-error" role="alert">{error}</p>}
        <button type="button" className="pq-button is-primary" disabled={busy || !selected} onClick={() => selected && onPick(selected)}>{busy ? 'Saving…' : selected ? `${identify ? 'Use' : replacing ? 'Replace with' : 'Add'} ${titleCase(selected.name)}` : 'Choose an exercise'}</button>
      </footer>
    </div>
  </dialog>;
}
