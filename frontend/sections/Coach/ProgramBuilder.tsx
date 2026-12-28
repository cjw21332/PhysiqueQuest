'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '../Home/icons';
import { api, type ExerciseRecord, type ProgramExercise, type SavedProgram } from '../../lib/api';
import { EXERCISES } from '../../lib/programCatalog';
import { formatRest, suggestFor, type TrainingContext } from '../../lib/programSuggest';
import { readPersonalExercises } from '../../lib/personalExercises';
import { titleCase } from '../../lib/titleCase';
import DeleteConfirmation from '../../components/DeleteConfirmation';
import PageBar from '../../components/PageBar';
import Sheet from '../../components/Sheet';
import { blankExercise, muscleLabel, newId, weekdayShort } from './programModel';
import './library.css';

type PickedExercise = { exerciseId: string; name: string; targetMuscle: string; equipment: string; source: string };

function Stepper({ label, value, min, max, step, format = String, onChange }: { label: string; value: number; min: number; max: number; step: number; format?: (value: number) => string; onChange: (value: number) => void }) {
  return <div className="k-field"><span className="k-label">{label}</span><div className="lx-stepper">
    <button type="button" aria-label={`Decrease ${label.toLowerCase()}`} disabled={value <= min} onClick={() => onChange(Math.max(min, value - step))}><Icon name="minus" size={16}/></button>
    <output aria-live="polite">{format(value)}</output>
    <button type="button" aria-label={`Increase ${label.toLowerCase()}`} disabled={value >= max} onClick={() => onChange(Math.min(max, value + step))}><Icon name="plus" size={16}/></button>
  </div></div>;
}

export default function ProgramBuilder({ ctx, initial, isNew, initialDay = 0, onCancel, onSaved }: { ctx: TrainingContext; initial: SavedProgram; isNew: boolean; initialDay?: number; onCancel: () => void; onSaved: (program: SavedProgram) => void }) {
  const [draft, setDraft] = useState<SavedProgram>(initial);
  const [dayIndex, setDayIndex] = useState(Math.min(Math.max(0, initialDay), initial.days.length - 1));
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [removingDay, setRemovingDay] = useState(false);
  // Program name and notes stay out of the way when you came to edit a day; a brand-new program starts with them.
  const [detailsOpen, setDetailsOpen] = useState(isNew && initial.source === 'custom');
  // Exercise cards collapse to a one-line summary so a long day stays scannable; short days start open.
  const [open, setOpen] = useState<Set<string>>(() => new Set(initial.days.flatMap(item => item.exercises.length <= 1 ? item.exercises.map(row => row.exerciseId) : [])));
  const [removed, setRemoved] = useState<{ dayId: string; index: number; row: ProgramExercise } | null>(null);
  const [leaving, setLeaving] = useState(false);
  const dirty = useMemo(() => JSON.stringify(draft) !== JSON.stringify(initial), [draft, initial]);
  const tabs = useRef<HTMLDivElement>(null);
  const toggleOpen = (id: string) => setOpen(current => { const next = new Set(current); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  const leave = () => { if (dirty && !busy) setLeaving(true); else onCancel(); };
  const selectDay = (index: number) => { setDayIndex(index); setRemoved(null); };
  const onTabKey = (event: React.KeyboardEvent) => {
    const last = draft.days.length - 1;
    const next = event.key === 'ArrowRight' ? Math.min(last, dayIndex + 1) : event.key === 'ArrowLeft' ? Math.max(0, dayIndex - 1) : event.key === 'Home' ? 0 : event.key === 'End' ? last : null;
    if (next === null) return;
    event.preventDefault(); selectDay(next);
    requestAnimationFrame(() => tabs.current?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]?.focus());
  };
  useEffect(() => { tabs.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest', inline: 'center' }); }, [dayIndex]);
  // Undo for a removed exercise lasts a few seconds, then the removal stands.
  useEffect(() => { if (!removed) return; const timer = window.setTimeout(() => setRemoved(null), 10000); return () => window.clearTimeout(timer); }, [removed]);
  const day = draft.days[Math.min(dayIndex, draft.days.length - 1)];
  const setDay = (change: (current: typeof day) => typeof day) => setDraft(current => ({ ...current, days: current.days.map((item, index) => index === dayIndex ? change(item) : item) }));
  const setExercise = (index: number, patch: Partial<ProgramExercise>) => setDay(current => ({ ...current, exercises: current.exercises.map((item, i) => i === index ? { ...item, ...patch } : item) }));
  const move = (index: number, by: number) => setDay(current => { const list = [...current.exercises]; [list[index], list[index + by]] = [list[index + by], list[index]]; return { ...current, exercises: list }; });
  const addDay = () => { setDraft(current => ({ ...current, days: [...current.days, { id: newId('day'), title: `Day ${current.days.length + 1}`, exercises: [] }] })); setDayIndex(draft.days.length); };
  const usedWeekdays = new Set(draft.days.map(item => item.weekday).filter(value => value !== undefined));
  // Copies the open day (exercises, sets, reps, weights, rest) onto the next free weekday after it.
  const duplicateDay = () => {
    const start = (day.weekday ?? -1) + 1;
    const weekday = [0, 1, 2, 3, 4, 5, 6].map(offset => (start + offset) % 7).find(value => !usedWeekdays.has(value));
    setDraft(current => ({ ...current, days: [...current.days, { ...day, id: newId('day'), title: `${day.title.trim() || 'Day'} copy`.slice(0, 60), weekday, exercises: day.exercises.map(row => ({ ...row })) }] }));
    setDayIndex(draft.days.length);
  };

  const save = async () => {
    const name = draft.name.trim();
    if (!name) { setError('Give your program a name.'); return; }
    if (draft.days.some(item => !item.title.trim())) { setError('Every day needs a name.'); return; }
    if (!draft.days.some(item => item.exercises.length)) { setError('Add at least one exercise.'); return; }
    const program: SavedProgram = { ...draft, name, notes: draft.notes?.trim() || undefined, days: draft.days.map(item => ({ ...item, title: item.title.trim(), exercises: item.exercises.map(row => ({ ...row, reps: row.reps?.trim() || undefined })) })) };
    setBusy(true); setError('');
    try { await api.saveProgram(program); onSaved(program); }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not save your program.'); }
    finally { setBusy(false); }
  };

  const title = isNew ? (initial.source === 'custom' ? 'New program' : 'Customize program') : 'Edit program';
  const removeExercise = (index: number) => {
    setRemoved({ dayId: day.id, index, row: day.exercises[index] });
    setDay(current => ({ ...current, exercises: current.exercises.filter((_, i) => i !== index) }));
  };
  const undoRemove = () => {
    if (!removed) return;
    setDraft(current => ({ ...current, days: current.days.map(item => item.id !== removed.dayId ? item : { ...item, exercises: [...item.exercises.slice(0, removed.index), removed.row, ...item.exercises.slice(removed.index)] }) }));
    setRemoved(null);
  };
  const allOpen = day.exercises.length > 0 && day.exercises.every(row => open.has(row.exerciseId));

  return <form className="lx-builder" onSubmit={event => { event.preventDefault(); void save(); }} aria-label={isNew ? 'Create program' : 'Edit program'}>
    <PageBar title={title} onBack={leave} disabled={busy} backLabel={dirty ? 'Back (asks before discarding changes)' : 'Back'}>{null}</PageBar>

    <button type="button" className="lx-name-button" aria-expanded={detailsOpen} aria-controls="ch-program-details" onClick={() => setDetailsOpen(value => !value)}>
      <strong className="k-big">{draft.name.trim() || 'Untitled program'}</strong><span className="k-text">{detailsOpen ? 'Done' : 'Rename · notes'}</span>
    </button>
    {detailsOpen && <div id="ch-program-details" className="lx-stack k-enter">
      <label className="k-field"><span className="k-label">Program name</span><input className="k-input" value={draft.name} maxLength={60} onChange={event => setDraft({ ...draft, name: event.target.value })} placeholder="e.g. Summer Push / Pull / Legs" disabled={busy}/></label>
      <label className="k-field"><span className="k-label">Notes <em>optional</em></span><textarea className="k-input" value={draft.notes ?? ''} maxLength={500} rows={2} onChange={event => setDraft({ ...draft, notes: event.target.value })} placeholder="Goal, cues or how to progress" disabled={busy}/></label>
    </div>}

    <div className="k-head k-block"><h3 id="ch-days-label">Training days</h3><span>{draft.days.length} of 7</span></div>
    <div className="k-chips is-scroll" role="tablist" aria-labelledby="ch-days-label" ref={tabs} onKeyDown={onTabKey}>
      {draft.days.map((item, index) => <button type="button" role="tab" id={`ch-tab-${item.id}`} aria-controls="ch-day-panel" tabIndex={index === dayIndex ? 0 : -1} key={item.id} aria-selected={index === dayIndex} className={`k-chip lx-tab ${index === dayIndex ? 'is-on' : ''}`} onClick={() => selectDay(index)}>{item.weekday !== undefined && <small>{weekdayShort[item.weekday]}</small>}{item.title || 'Untitled'}<em aria-label={`${item.exercises.length} exercises`}>{item.exercises.length}</em></button>)}
      {draft.days.length < 7 && <button type="button" className="k-text" onClick={addDay} disabled={busy}><Icon name="plus" size={18}/>Add day</button>}
    </div>

    <div id="ch-day-panel" role="tabpanel" aria-labelledby={`ch-tab-${day.id}`} className="lx-stack lx-gap">
      <section aria-label={`${day.title || 'Day'} settings`}>
        <div className="lx-fields">
          <label className="k-field"><span className="k-label">Day name</span><input className="k-input" value={day.title} maxLength={60} onChange={event => setDay(current => ({ ...current, title: event.target.value }))} placeholder="e.g. Push" disabled={busy}/></label>
          <label className="k-field"><span className="k-label">Weekday</span><select className="k-input" value={day.weekday ?? ''} onChange={event => setDay(current => ({ ...current, weekday: event.target.value === '' ? undefined : Number(event.target.value) }))} disabled={busy}>
            <option value="">Any day</option>
            {weekdayShort.map((name, index) => <option key={name} value={index} disabled={usedWeekdays.has(index) && day.weekday !== index}>{name}{usedWeekdays.has(index) && day.weekday !== index ? ' (taken)' : ''}</option>)}
          </select></label>
        </div>
        <div className="k-actions is-flush">
          {draft.days.length < 7 && day.exercises.length > 0 && <button type="button" className="k-text" onClick={duplicateDay} disabled={busy}>Duplicate day</button>}
          {draft.days.length > 1 && <button type="button" className="k-text is-danger" onClick={() => setRemovingDay(true)} disabled={busy}>Remove this day</button>}
        </div>
      </section>

      {day.exercises.length > 0 && <section>
        <div className="k-head"><h3>Exercises</h3>{day.exercises.length > 1 && <button type="button" className="k-text" onClick={() => setOpen(current => { const next = new Set(current); day.exercises.forEach(row => allOpen ? next.delete(row.exerciseId) : next.add(row.exerciseId)); return next; })}>{allOpen ? 'Collapse all' : 'Expand all'}</button>}</div>
        <ol className="k-group">{day.exercises.map((row, index) => {
          const hint = suggestFor(row, ctx);
          const label = titleCase(row.name.toLocaleLowerCase());
          const expanded = open.has(row.exerciseId);
          const summary = `${row.sets} × ${row.reps?.trim() || hint.reps}${row.weight !== undefined ? ` · ${row.loadBase ? `${row.loadBase} + ` : ''}${row.weight} ${row.unit}` : ''} · rest ${formatRest(row.restSets)}`;
          return <li key={row.exerciseId} className={expanded ? 'is-open' : ''}>
            <button type="button" className="k-row lx-fold" aria-expanded={expanded} aria-controls={`ch-ex-${row.exerciseId}`} onClick={() => toggleOpen(row.exerciseId)}>
              <span className="k-grow"><strong>{label}</strong><small>{expanded ? [muscleLabel(row.targetMuscle), row.equipment && titleCase(row.equipment.toLocaleLowerCase())].filter(Boolean).join(' · ') || 'Tap to collapse' : summary}</small></span>
              <Icon name="chevron-down" size={20}/>
            </button>
            {expanded && <div id={`ch-ex-${row.exerciseId}`} className="lx-fold-body">
              <div className="lx-grid">
                <Stepper label="Sets" value={row.sets} min={1} max={10} step={1} onChange={sets => setExercise(index, { sets })}/>
                <label className="k-field"><span className="k-label">Reps <em>optional</em></span><input className="k-input" inputMode="text" value={row.reps ?? ''} maxLength={20} placeholder={hint.reps} aria-label={`Reps for ${label}`} onChange={event => setExercise(index, { reps: event.target.value })}/></label>
                <div className="k-field lx-wide"><span className="k-label">Weight <em>optional</em></span><div className="lx-weight">
                  <div role="group" aria-label={`Bar for ${label}`}><button type="button" className="k-chip" aria-pressed={Boolean(row.loadBase)} title="Tap to switch: plates on a bar, plates on an EZ bar, or a total weight" onClick={() => setExercise(index, { loadBase: !row.loadBase ? (/ez/i.test(row.name) ? 'EZ bar' : 'Bar') : row.loadBase === 'Bar' ? 'EZ bar' : undefined })}>{row.loadBase === 'EZ bar' ? 'EZ bar +' : 'Bar +'}</button></div>
                  <input className="k-input" inputMode="decimal" value={row.weight ?? ''} maxLength={7} placeholder={hint.weight === undefined ? 'BW' : String(hint.unit === row.unit ? hint.weight : '')} aria-label={`Weight for ${label} in ${row.unit}`} onChange={event => { const value = event.target.value; if (!/^\d{0,4}(\.\d{0,2})?$/.test(value)) return; setExercise(index, { weight: value === '' ? undefined : Math.min(1000, Number(value)) }); }}/>
                  <div className="k-seg" role="group" aria-label={`Weight unit for ${label}`}>{(['kg', 'lbs'] as const).map(unit => <button type="button" key={unit} aria-pressed={row.unit === unit} onClick={() => setExercise(index, { unit })}>{unit}</button>)}</div>
                </div></div>
                <Stepper label="Rest between sets" value={row.restSets} min={0} max={600} step={15} format={formatRest} onChange={restSets => setExercise(index, { restSets })}/>
                <Stepper label="Rest after exercise" value={row.restNext} min={0} max={600} step={15} format={formatRest} onChange={restNext => setExercise(index, { restNext })}/>
              </div>
              <button type="button" className="k-text " onClick={() => setExercise(index, { sets: hint.sets, reps: hint.reps, unit: hint.unit, weight: hint.weight, restSets: hint.restSets, restNext: hint.restNext })}>Use suggestion · {hint.sets} × {hint.reps}{hint.weight !== undefined ? ` @ ${hint.weight} ${hint.unit}${hint.perHand ? ' each' : ''}` : ''}</button>
              <div className="lx-arrange" role="group" aria-label={`Arrange ${label}`}>
                <button type="button" className="k-icon" aria-label={`Move ${label} up`} disabled={index === 0 || busy} onClick={() => move(index, -1)}><Icon name="arrow-up" size={20}/></button>
                <button type="button" className="k-icon" aria-label={`Move ${label} down`} disabled={index === day.exercises.length - 1 || busy} onClick={() => move(index, 1)}><Icon name="arrow-down" size={20}/></button>
                <button type="button" className="k-text is-danger" aria-label={`Remove ${label}`} disabled={busy} onClick={() => removeExercise(index)}>Remove</button>
              </div>
            </div>}
          </li>;
        })}</ol>
      </section>}
      {removed && removed.dayId === day.id && <p className="k-notice lx-undo" role="status"><span>Removed {titleCase(removed.row.name.toLocaleLowerCase())}</span><button type="button" className="k-text" onClick={undoRemove}>Undo</button></p>}
      {!day.exercises.length && <p className="k-note">No exercises on {day.title || 'this day'} yet.</p>}
      <button type="button" className="pq-button" onClick={() => setPicking(true)} disabled={busy}><Icon name="plus" size={18}/>Add exercise</button>
    </div>

    {error && <p className="k-error lx-gap" role="alert">{error}</p>}
    <div className="k-dock lx-save"><span className="k-note" role="status">{busy ? 'Saving…' : dirty ? 'Unsaved changes' : isNew ? '' : 'All changes saved'}</span><button type="submit" className="pq-button is-primary" disabled={busy}>{busy ? 'Saving…' : isNew ? 'Save program' : 'Save changes'}</button></div>

    {picking && <ExercisePicker taken={new Set(day.exercises.map(item => item.exerciseId))} onClose={() => setPicking(false)} onPick={item => { setDay(current => ({ ...current, exercises: [...current.exercises, blankExercise(item, ctx)] })); setOpen(current => new Set(current).add(item.exerciseId)); setPicking(false); }}/>}
    {removingDay && <DeleteConfirmation title="Remove this day?" description={`${day.title || 'This day'} and its ${day.exercises.length} exercises will be removed when you save.`} confirmLabel="Remove day" onCancel={() => setRemovingDay(false)} onConfirm={() => { setDraft(current => ({ ...current, days: current.days.filter((_, index) => index !== dayIndex) })); setDayIndex(0); setRemovingDay(false); }}/>}
    {leaving && <DeleteConfirmation title="Discard your changes?" description="You have edits that are not saved yet. Leaving now throws them away." confirmLabel="Discard changes" onCancel={() => setLeaving(false)} onConfirm={() => { setLeaving(false); onCancel(); }}/>}
  </form>;
}

function ExercisePicker({ taken, onClose, onPick }: { taken: Set<string>; onClose: () => void; onPick: (item: PickedExercise) => void }) {
  const [query, setQuery] = useState('');
  const [remote, setRemote] = useState<ExerciseRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [remoteError, setRemoteError] = useState('');
  useEffect(() => {
    const term = query.trim();
    if (term.length < 2) { setRemote([]); setRemoteError(''); return; }
    let active = true;
    const timer = window.setTimeout(() => {
      setLoading(true);
      void api.getExercises({ search: term, limit: 20 }).then(data => { if (active) { setRemote(data.items); setRemoteError(''); } }).catch(() => { if (active) { setRemote([]); setRemoteError('The online exercise library is unavailable. Suggested and custom exercises still work.'); } }).finally(() => { if (active) setLoading(false); });
    }, 300);
    return () => { active = false; window.clearTimeout(timer); };
  }, [query]);
  const term = query.trim().toLowerCase();
  const results = useMemo(() => {
    let personal: PickedExercise[] = [];
    try { personal = readPersonalExercises().map(item => ({ exerciseId: item._id, name: item.name, targetMuscle: item.targetMuscle, equipment: item.equipment, source: 'My exercise' })); } catch { /* Personal exercises are optional. */ }
    const suggested = Object.values(EXERCISES).map(item => ({ exerciseId: `pq-${item.key}`, name: item.name, targetMuscle: item.muscle, equipment: item.equipment, source: 'Suggested' }));
    const library = remote.map(item => ({ exerciseId: item._id, name: titleCase(item.name.toLocaleLowerCase()), targetMuscle: item.targetMuscle || item.group || '', equipment: item.equipment || '', source: 'Library' }));
    const seen = new Set<string>();
    return [...personal, ...suggested, ...library].filter(item => !term || `${item.name} ${item.targetMuscle} ${item.equipment}`.toLowerCase().includes(term)).filter(item => { const key = item.name.toLowerCase(); if (seen.has(key)) return false; seen.add(key); return true; }).slice(0, 60);
  }, [remote, term]);
  const custom = query.trim();
  return <Sheet title="Add exercise" onClose={onClose}>
    <label className="lx-search"><Icon name="search" size={20}/><input className="k-input" type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search exercises or muscles" aria-label="Search exercises" autoFocus/></label>
    {loading && <p className="k-note" role="status">Searching the library…</p>}
    {remoteError && <p className="k-note">{remoteError}</p>}
    <ul className="lx-pick-list">{results.map(item => <li key={item.exerciseId}><button type="button" className="k-row" disabled={taken.has(item.exerciseId)} onClick={() => onPick(item)}>
      <span className="k-grow">{item.name}<small>{[muscleLabel(item.targetMuscle), item.equipment && titleCase(item.equipment)].filter(Boolean).join(' · ')}</small></span>
      <span className="k-end">{taken.has(item.exerciseId) ? 'Added' : item.source}</span>
    </button></li>)}</ul>
    {custom.length >= 2 && <button type="button" className="pq-button" onClick={() => onPick({ exerciseId: newId('custom').slice(0, 80), name: custom.slice(0, 120), targetMuscle: '', equipment: '', source: 'Custom' })}><Icon name="plus" size={18}/>Add “{custom.slice(0, 40)}” as a custom exercise</button>}
    {!results.length && custom.length < 2 && <p className="k-note">Type at least two letters to search.</p>}
    {!loading && !results.length && custom.length >= 2 && <p className="k-note" role="status">No exercises match “{custom.slice(0, 40)}”.</p>}
  </Sheet>;
}
