'use client';
import { equipmentLabel as labelFor } from '../../lib/equipment';
import { useEffect, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { Icon } from '../Home/icons';
import type { Profile } from '../Home/types';
import { api, type CoachExercise, type ProgramDay, type SavedProgram } from '../../lib/api';
import { ATHLETES, HEALTH_PROGRAMS, SPLITS, type ProgramTemplate } from '../../lib/programCatalog';
import { formatLoad, formatRest, sessionMinutes, suggestFor, type TrainingContext } from '../../lib/programSuggest';
import { useSavedPrograms } from '../../hooks/useSavedPrograms';
import { useBackendConnection } from '../../hooks/useBackendConnection';
import { useCoachPlan } from '../../hooks/useCoachPlan';
import { useTrainingContext } from '../../hooks/useTrainingContext';
import DeleteConfirmation from '../../components/DeleteConfirmation';
import PageBar from '../../components/PageBar';
import ProgramBuilder from './ProgramBuilder';
import { noteToProgram } from '../../lib/noteProgram';
import { adaptProgram, dayToSession, newId, planExercises, programExerciseCount, programWeek, templateToProgram, weekPayload, weekdayLong, weekdayShort } from './programModel';

// Program screens keep ids, not computed programs, so equipment or profile changes re-render them live.
type Ref = { templateId?: string; program?: SavedProgram };
type Screen = { kind: 'hub' } | { kind: 'import' } | ({ kind: 'detail' } & Ref) | ({ kind: 'day'; dayId: string } & Ref) | { kind: 'build'; draft: SavedProgram; isNew: boolean; initialDay?: number; from?: Screen };
type StartFn = (exercises: CoachExercise[], title: string) => void;
const TEMPLATES = [...SPLITS, ...ATHLETES, ...HEALTH_PROGRAMS];
export const equipmentLabel = (equipment: string[] = []) => equipment.length ? equipment.map(labelFor).join(', ') : 'Full Gym';
const sourceLabel = { custom: 'Custom', split: 'Split', athlete: 'Athlete' } as const;
const pageLabel = (template?: ProgramTemplate, program?: SavedProgram) => template?.kind === 'athlete' ? 'Athlete program' : template && HEALTH_PROGRAMS.includes(template) ? 'Health program' : template ? 'Training split' : program?.source === 'custom' ? 'My program' : 'Saved program';
const setCount = (day: ProgramDay) => day.exercises.reduce((sum, item) => sum + item.sets, 0);
const muscles = (day: ProgramDay) => [...new Set(day.exercises.map(item => item.targetMuscle).filter(Boolean))].slice(0, 4).join(' · ');

function WeekDots({ days, label }: { days: (number | undefined)[]; label: string }) {
  return <span className="ch-dots" role="img" aria-label={label}>{weekdayShort.map((day, index) => <i key={day} className={days.includes(index) ? 'is-on' : ''} aria-hidden="true">{day[0]}</i>)}</span>;
}

export default function ProgramsHub({ profile, onStart, onOpenPlan }: { profile: Profile; onStart: StartFn; onOpenPlan: () => void }) {
  const router = useRouter();
  const ctx = useTrainingContext(profile);
  const { programs, loading, error, refresh } = useSavedPrograms();
  const { plan } = useCoachPlan();
  const [screen, setScreen] = useState<Screen>({ kind: 'hub' });
  const [filter, setFilter] = useState('All');
  const [notice, setNotice] = useState('');
  useEffect(() => { document.querySelector('.k-scroll')?.scrollTo({ top: 0 }); }, [screen]);
  const openTemplate = (template: ProgramTemplate) => { setNotice(''); setScreen({ kind: 'detail', templateId: template.id }); };
  const create = () => setScreen({ kind: 'build', isNew: true, draft: { id: newId('prog'), name: '', source: 'custom', days: [{ id: newId('day'), title: 'Day 1', exercises: [] }] } });

  if (screen.kind === 'import') return <NoteImport trainingDays={profile.days ?? []} onCancel={() => setScreen({ kind: 'hub' })} onReady={draft => setScreen({ kind: 'build', isNew: true, from: { kind: 'import' },
    // Notes rarely list rests, so imported exercises get the same rest rule as every other plan.
    draft: { ...draft, days: draft.days.map(day => ({ ...day, exercises: day.exercises.map(row => { const hint = suggestFor(row, ctx); return { ...row, restSets: hint.restSets, restNext: hint.restNext }; }) })) } })}/>;
  if (screen.kind === 'build') return <ProgramBuilder ctx={ctx} initial={screen.draft} isNew={screen.isNew} initialDay={screen.initialDay} onCancel={() => setScreen(screen.from ?? { kind: 'hub' })} onSaved={saved => { setNotice(`${saved.name} saved to My programs.`); setScreen({ kind: 'detail', program: saved }); }}/>;
  if (screen.kind === 'detail' || screen.kind === 'day') {
    const template = TEMPLATES.find(item => item.id === screen.templateId);
    // Templates are stored in their full-gym form; the equipment fit is applied on every render.
    const base = template ? templateToProgram(template, ctx) : programs.find(item => item.id === screen.program?.id) ?? screen.program;
    if (base) {
      const { program, swaps } = adaptProgram(base, profile.equipment, ctx);
      const ref: Ref = template ? { templateId: template.id } : { program: base };
      const toOverview = () => { setNotice(''); setScreen({ kind: 'detail', ...ref }); };
      // Built-in programs are edited as your own copy; your programs are edited in place.
      const edit = (dayId?: string) => {
        const initialDay = Math.max(0, program.days.findIndex(day => day.id === dayId));
        setScreen({ kind: 'build', isNew: !!template, initialDay, from: screen, draft: template ? { ...program, id: newId('prog'), days: program.days.map(day => ({ ...day, id: newId('day') })) } : program });
      };
      const shared = { program, base, template, owned: !template, planVersion: plan?.programVersion, onStart, onEdit: edit };
      if (screen.kind === 'day') {
        const day = program.days.find(item => item.id === screen.dayId);
        if (day) return <ProgramDayView key={day.id} {...shared} day={day} ctx={ctx} onBack={toOverview} onSelect={dayId => setScreen({ kind: 'day', dayId, ...ref })} onOpenPlan={onOpenPlan} onDayDeleted={toOverview}/>;
      }
      return <ProgramOverview key={base.id} {...shared} swaps={swaps} equipment={equipmentLabel(profile.equipment)} notice={notice}
        onBack={() => { setNotice(''); setScreen({ kind: 'hub' }); }}
        onOpenDay={dayId => setScreen({ kind: 'day', dayId, ...ref })}
        onApplied={onOpenPlan}
        onDeleted={() => { setNotice(''); setScreen({ kind: 'hub' }); }}/>;
    }
  }

  const filters = ['All', '6', '5', '4', '3', '2', '1'];
  const splits = SPLITS.filter(item => filter === 'All' || item.daysPerWeek.split('-').includes(filter));
  const healthLabels = new Set([...(profile.conditions ?? []), ...(profile.injuries ?? []), ...(profile.healthRisks ?? [])]);
  const matchesHealth = (item: ProgramTemplate) => item.forConditions?.some(label => healthLabels.has(label)) ?? false;
  const healthPrograms = [...HEALTH_PROGRAMS].sort((a, b) => Number(matchesHealth(b)) - Number(matchesHealth(a)));
  const programRow = (item: ProgramTemplate, extra: ReactNode) => <button type="button" key={item.id} className="k-row ch-program" onClick={() => openTemplate(item)}>
    <span className="ch-days" aria-hidden="true"><b>{item.daysPerWeek}</b>days</span>
    <span className="k-grow"><strong>{item.name}</strong>{extra}</span>
    <Icon name="chevron-right" size={18}/>
  </button>;
  return <div className="k-enter">
    <div className="k-tiles">
      <button type="button" className="k-tile is-primary" onClick={create}><Icon name="plus" size={24}/>Create a program</button>
      <button type="button" className="k-tile" onClick={() => { setNotice(''); setScreen({ kind: 'import' }); }}><Icon name="clipboard" size={24}/>Import from notes</button>
    </div>

    <section className="k-block" aria-labelledby="ch-mine-heading">
      <div className="k-head"><h3 id="ch-mine-heading">My programs</h3>{programs.length > 0 && <span>{programs.length}</span>}</div>
      {loading && <span className="k-skel" role="status" aria-label="Loading your programs"/>}
      {error && !loading && <p className="k-notice is-danger" role="alert">Could not load your programs. <button type="button" className="k-text is-danger" onClick={() => void refresh()}>Retry</button></p>}
      {(plan || programs.length > 0) && <div className="k-group">
        {plan && <button type="button" className="k-row" onClick={onOpenPlan}>
          <span className="k-grow"><strong>Your weekly plan</strong><small>{plan.goal || profile.goal || 'General fitness'}{plan.sessionCount ? ` · ${plan.sessionCount} sessions a week` : ''} · {plan.duration}</small><WeekDots days={plan.days.filter(day => day.isWorkoutDay).map(day => day.index)} label={`${plan.sessionCount} training days`}/></span>
          <Icon name="chevron-right" size={18}/>
        </button>}
        {programs.map(program => { const adapted = adaptProgram(program, profile.equipment, ctx).swaps.length > 0; return <button type="button" key={program.id} className="k-row ch-saved" onClick={() => { setNotice(''); setScreen({ kind: 'detail', program }); }}>
          <span className="k-grow"><strong>{program.name}</strong><small>{program.days.length} {program.days.length === 1 ? 'day' : 'days'} · {programExerciseCount(program)} exercises · {sourceLabel[program.source]}</small>{adapted && <small>Adapted to your equipment</small>}<WeekDots days={programWeek(program).map(item => item.dayIndex)} label={`Trains ${programWeek(program).map(item => weekdayShort[item.dayIndex]).join(', ')}`}/></span>
          <Icon name="chevron-right" size={18}/>
        </button>; })}
      </div>}
      {!loading && !error && !programs.length && <p className="k-note ch-after">No saved programs yet.</p>}
    </section>

    <section className="k-block" aria-labelledby="ch-split-heading">
      <div className="k-head"><h3 id="ch-split-heading">Training splits</h3></div>
      <p className="k-note ch-match"><span>Matched to your equipment: <b>{equipmentLabel(profile.equipment)}</b></span><button type="button" className="k-text" onClick={() => router.push('/me/training?from=programs')}>Change</button></p>
      <div className="k-chips is-scroll ch-filter" role="group" aria-label="Filter splits by days per week">{filters.map(value => <button type="button" className="k-chip" key={value} aria-pressed={filter === value} onClick={() => setFilter(value)}>{value === 'All' ? 'All' : `${value} days`}</button>)}</div>
      <div className="k-group">{splits.map(split => programRow(split, <small>{split.summary}</small>))}</div>
    </section>

    <section className="k-block" aria-labelledby="ch-athlete-heading">
      <div className="k-head"><h3 id="ch-athlete-heading">Athlete programs</h3></div>
      <div className="ch-athletes">{ATHLETES.map(item => <button type="button" key={item.id} className="k-tile ch-athlete" onClick={() => openTemplate(item)} aria-label={`${item.name}, inspired by ${item.athlete}, ${item.daysPerWeek} days a week`}>
        <strong>{item.athlete}</strong><span>{item.name}<small>{item.tag} · {item.daysPerWeek} days</small></span>
      </button>)}</div>
      <p className="k-note ch-after">Built from publicly described training styles. Not affiliated with or endorsed by these athletes.</p>
    </section>

    <section className="k-block" aria-labelledby="ch-health-heading">
      <div className="k-head"><h3 id="ch-health-heading">For injuries &amp; conditions</h3></div>
      <div className="k-group">{healthPrograms.map(item => programRow(item, <><small>{item.summary}</small>{matchesHealth(item) && <em>Matches your health profile</em>}</>))}</div>
      <p className="k-note ch-after">General exercise guidance, not treatment. Ask your doctor or physiotherapist before starting, and stop any exercise that causes pain.</p>
    </section>
  </div>;
}

type Shared = { program: SavedProgram; base: SavedProgram; template?: ProgramTemplate; owned: boolean; planVersion?: string; onStart: StartFn; onEdit: (dayId?: string) => void };

/** Removes one day from your own program; the saved list refreshes from the response. */
function useDayDelete(base: SavedProgram, onDone: () => void) {
  const [target, setTarget] = useState<ProgramDay | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const confirm = async () => {
    if (!target) return;
    setBusy(true); setError('');
    try { await api.saveProgram({ ...base, days: base.days.filter(day => day.id !== target.id) }); setTarget(null); onDone(); }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not delete this day.'); }
    finally { setBusy(false); }
  };
  const canDelete = (day: ProgramDay) => base.days.length > 1 && base.days.some(item => item.id !== day.id && item.exercises.length);
  const dialog = target && <DeleteConfirmation title={`Delete ${target.title}?`} description={`${target.title} and its ${target.exercises.length} exercises are removed from this program. Logged workouts are kept.`} confirmLabel="Delete day" busy={busy} error={error} onCancel={() => { setTarget(null); setError(''); }} onConfirm={() => void confirm()}/>;
  return { ask: setTarget, canDelete, dialog };
}

/** Page 1: the whole split, one row per weekday, with actions per day and for the whole program. */
function ProgramOverview({ program, base, template, owned, planVersion, swaps, equipment, notice, onStart, onEdit, onBack, onOpenDay, onApplied, onDeleted }: Shared & { swaps: { from: string; to: string }[]; equipment: string; notice: string; onBack: () => void; onOpenDay: (dayId: string) => void; onApplied: () => void; onDeleted: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(notice);
  const [confirm, setConfirm] = useState<'apply' | 'delete' | null>(null);
  // Your weekly plan is versioned on the server, so changing it waits for a connection.
  const online = useBackendConnection();
  const week = programWeek(program);
  const byWeekday = new Map(week.map(item => [item.dayIndex, item.day]));
  const exercises = programExerciseCount(program);
  const avgMinutes = week.length ? Math.round(week.reduce((sum, item) => sum + sessionMinutes(item.day.exercises), 0) / week.length / 5) * 5 : 0;
  const dayDelete = useDayDelete(base, () => setSaved('Day deleted.'));
  const summary = week.map(item => `${weekdayShort[item.dayIndex]} ${item.day.title}`).join(', ');
  const run = async (action: () => Promise<unknown>, fallback: string) => {
    setBusy(true); setError('');
    try { await action(); return true; }
    catch (err) { setError(err instanceof Error ? err.message : fallback); return false; }
    finally { setBusy(false); }
  };
  const apply = async () => {
    if (!planVersion) { setError('Your plan is still loading. Check your connection and try again.'); return; }
    if (await run(() => api.replaceCoachWeek({ programVersion: planVersion, days: weekPayload(program) }), 'Could not update your weekly plan.')) { setConfirm(null); onApplied(); }
  };
  const save = async () => { if (await run(() => api.saveProgram({ ...base, id: newId('prog') }), 'Could not save this program.')) setSaved(`${program.name} saved to My programs.`); };
  const remove = async () => { if (await run(() => api.deleteProgram(program.id), 'Could not delete this program.')) onDeleted(); else setConfirm(null); };

  return <div>
    <PageBar title={pageLabel(template, program)} backLabel="Back to programs" onBack={onBack}/>
    <h2 className="ch-title">{program.name}</h2>
    <p className="ch-focus">{template?.athlete ? `Inspired by ${template.athlete}` : sourceLabel[program.source]}</p>
    {(template?.detail || program.notes) && <p className="ch-about">{template?.detail || program.notes}</p>}
    <dl className="ch-stats is-large">
      <div><dt>Training days</dt><dd>{week.length}</dd></div>
      <div><dt>Exercises</dt><dd>{exercises}</dd></div>
      <div><dt>Per session</dt><dd>≈ {avgMinutes}<small>min</small></dd></div>
    </dl>
    {program.source !== 'athlete' && <details className="ch-adapt" open={swaps.length > 0 && swaps.length <= 3}>
      <summary><Icon name={swaps.length ? 'dumbbell' : 'check'} size={18}/><span>{swaps.length ? `Adapted to your equipment · ${swaps.length} ${swaps.length === 1 ? 'swap' : 'swaps'}` : 'Fits your equipment'}<small>{equipment}</small></span></summary>
      {swaps.length ? <ul>{swaps.map(item => <li key={item.from}><s>{item.from}</s> → <b>{item.to}</b></li>)}</ul> : null}
    </details>}

    <section className="k-block" aria-labelledby="ch-week-heading">
      <div className="k-head"><h3 id="ch-week-heading">Your week</h3></div>
      <ol className="k-group">{weekdayLong.map((name, index) => {
        const day = byWeekday.get(index);
        if (!day) return <li key={name} className="ch-restday"><span className="ch-weekday" aria-hidden="true">{weekdayShort[index]}</span><span><span className="visually-hidden">{name}: </span>Rest day</span></li>;
        return <li key={name}>
          <button type="button" className="k-row" onClick={() => onOpenDay(day.id)} aria-label={`${name}: ${day.title}, ${day.exercises.length} exercises. Open day`}>
            <span className="ch-weekday" aria-hidden="true">{weekdayShort[index]}</span>
            <span className="k-grow"><strong>{day.title}</strong><small>{day.exercises.length} exercises · {setCount(day)} sets · ≈ {sessionMinutes(day.exercises)} min</small>{muscles(day) && <small>{muscles(day)}</small>}</span>
            <Icon name="chevron-right" size={18}/>
          </button>
          <div className="k-actions">
            <button type="button" className="k-text" onClick={() => onStart(dayToSession(day), `${program.name} · ${day.title}`.slice(0, 80))} disabled={day.exercises.length > 50} aria-label={`Start ${day.title}`}>Start</button>
            <button type="button" className="k-text" onClick={() => onEdit(day.id)} aria-label={`Edit ${day.title}`}>Edit</button>
            {owned && <button type="button" className="k-text is-danger" onClick={() => dayDelete.ask(day)} disabled={!dayDelete.canDelete(day)} aria-label={`Delete ${day.title}`}>Delete</button>}
          </div>
        </li>;
      })}</ol>
    </section>

    {template?.athlete && <p className="k-note ch-after">Exercise selection, sets and loads are PhysiqueQuest suggestions, not the athlete&apos;s own program.</p>}
    {saved && <p className="k-notice ch-after" role="status">{saved}</p>}
    {error && !confirm && <p className="k-error ch-after" role="alert">{error}</p>}
    <div className="k-pair ch-after">{owned ? <button type="button" className="pq-button is-quiet-danger" onClick={() => { setError(''); setConfirm('delete'); }} disabled={busy}><Icon name="trash" size={18}/>Delete program</button> : <>
      <button type="button" className="pq-button" onClick={() => void save()} disabled={busy || Boolean(saved)}>{saved ? 'Saved' : busy ? 'Saving…' : 'Save program'}</button>
      <button type="button" className="pq-button" onClick={() => onEdit()} disabled={busy}>Customize</button>
    </>}</div>
    <div className="k-dock"><button type="button" className="pq-button is-primary" disabled={busy || !week.length || !online} title={online ? undefined : 'Needs an internet connection'} onClick={() => { setError(''); setConfirm('apply'); }}>Use as my weekly plan</button></div>
    {confirm === 'apply' && <DeleteConfirmation tone="primary" icon="calendar" title="Replace your weekly plan?" description={`Your Today tab will follow ${program.name}: ${summary}. Every other day becomes a rest day. Logged workouts are kept. Changing your goal, training days or equipment later builds a new plan.`} confirmLabel="Replace weekly plan" busyLabel="Updating…" busy={busy} error={error} onCancel={() => setConfirm(null)} onConfirm={() => void apply()}/>}
    {confirm === 'delete' && <DeleteConfirmation title="Delete this program?" description={`${program.name} will be removed from My programs. Logged workouts and your weekly plan are kept.`} confirmLabel="Delete program" busy={busy} error={error} onCancel={() => setConfirm(null)} onConfirm={() => void remove()}/>}
    {dayDelete.dialog}
  </div>;
}

/** Page 2: one training day with its exercises; start it, edit it, delete it or put it on your weekly plan. */
function ProgramDayView({ program, base, template, owned, planVersion, day, ctx, onStart, onEdit, onBack, onSelect, onOpenPlan, onDayDeleted }: Shared & { day: ProgramDay; ctx: TrainingContext; onBack: () => void; onSelect: (dayId: string) => void; onOpenPlan: () => void; onDayDeleted: () => void }) {
  const week = programWeek(program);
  const weekday = week.find(item => item.day.id === day.id)?.dayIndex ?? day.weekday ?? (new Date().getDay() + 6) % 7;
  const [target, setTarget] = useState(weekday);
  const [applying, setApplying] = useState(false);
  const online = useBackendConnection();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const dayDelete = useDayDelete(base, onDayDeleted);
  const rows = day.exercises.map(row => ({ row, hint: suggestFor(row, ctx, template?.style) }));
  const basis = rows.some(item => item.hint.basis === 'history') ? 'Weights use your logged best sets where available.' : 'Starting weights are estimated from your profile.';
  const apply = async () => {
    if (!planVersion) { setError('Your plan is still loading. Check your connection and try again.'); return; }
    setBusy(true); setError('');
    try { await api.updateCoachDay({ programVersion: planVersion, dayIndex: target, title: day.title.trim().slice(0, 80) || 'Workout', exercises: planExercises(day) }); setApplying(false); setDone(`${day.title} is now your ${weekdayLong[target]} workout.`); }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not update your plan.'); }
    finally { setBusy(false); }
  };

  return <div>
    <PageBar title={program.name} backLabel={`Back to ${program.name}`} onBack={onBack}/>
    {week.length > 1 && <div className="k-chips is-scroll" role="tablist" aria-label="Program days">{week.map(item => <button type="button" role="tab" key={item.day.id} aria-selected={item.day.id === day.id} className={`k-chip ch-tab ${item.day.id === day.id ? 'is-on' : ''}`} onClick={() => onSelect(item.day.id)}><small>{weekdayShort[item.dayIndex]}</small>{item.day.title}</button>)}</div>}
    <div className="k-enter" key={day.id}>
      <h2 className="ch-title ch-after">{day.title}</h2>
      <dl className="ch-stats">
        <div><dt>Time</dt><dd>≈ {sessionMinutes(day.exercises)} min</dd></div>
        <div><dt>Exercises</dt><dd>{day.exercises.length}</dd></div>
        <div><dt>Sets</dt><dd>{setCount(day)}</dd></div>
      </dl>
      {rows.length > 0 && <ol className="k-group">{rows.map(({ row, hint }, index) => {
        const reps = row.reps || hint.reps, weight = row.weight ?? hint.weight;
        return <li key={row.exerciseId} className="ch-exercise">
          <span className="ch-num" aria-hidden="true">{index + 1}</span>
          <div>
            <strong>{row.name}</strong>
            <small>{[row.targetMuscle, row.equipment].filter(Boolean).join(' · ')}</small>
            <dl className="ch-spec">
              <div><dt>Sets</dt><dd>{row.sets}</dd></div>
              <div><dt>Reps</dt><dd>{reps}{!row.reps && <em>suggested</em>}</dd></div>
              <div><dt>Weight</dt><dd>{formatLoad({ weight, unit: row.weight !== undefined ? row.unit : hint.unit, perHand: hint.perHand, base: row.weight !== undefined ? row.loadBase : undefined })}{row.weight === undefined && weight !== undefined && <em>suggested</em>}</dd></div>
              <div><dt>Rest</dt><dd>{formatRest(row.restSets)}<em>{formatRest(row.restNext)} after</em></dd></div>
            </dl>
          </div>
        </li>;
      })}</ol>}
      {!day.exercises.length && <p className="k-empty">No exercises on this day yet.</p>}
      <p className="k-note ch-after">{basis}</p>
    </div>
    {done && <p className="k-notice ch-after" role="status">{done} <button type="button" className="k-text" onClick={onOpenPlan}>Open Today</button></p>}
    {error && !applying && <p className="k-error ch-after" role="alert">{error}</p>}
    <div className="ch-stack ch-after">
      <button type="button" className="pq-button" disabled={!day.exercises.length || busy || !online} title={online ? undefined : 'Needs an internet connection'} onClick={() => { setError(''); setTarget(weekday); setApplying(true); }}>Use for {weekdayLong[weekday]} in my plan</button>
      <div className="k-pair">
        <button type="button" className="pq-button" onClick={() => onEdit(day.id)} disabled={busy}>{owned ? 'Edit day' : 'Customize'}</button>
        {owned && <button type="button" className="pq-button is-quiet-danger" onClick={() => dayDelete.ask(day)} disabled={busy || !dayDelete.canDelete(day)}>Delete day</button>}
      </div>
    </div>
    <div className="k-dock"><button type="button" className="pq-button is-primary" disabled={!day.exercises.length || day.exercises.length > 50} onClick={() => onStart(dayToSession(day), `${program.name} · ${day.title}`.slice(0, 80))}>Start {day.title}</button></div>
    {applying && <DeleteConfirmation tone="primary" icon="calendar" title={`Use ${day.title} in your plan?`} description={`It replaces the ${weekdayLong[target]} workout in your Today tab. Your other days stay the same.`} confirmLabel={`Use on ${weekdayLong[target]}`} busyLabel="Updating…" busy={busy} error={error} onCancel={() => setApplying(false)} onConfirm={() => void apply()}>
      <div className="k-chips ch-weekdays" role="radiogroup" aria-label="Day of the week">{weekdayShort.map((name, index) => <button type="button" role="radio" className="k-chip" key={name} aria-checked={target === index} aria-label={weekdayLong[index]} onClick={() => setTarget(index)} disabled={busy}>{name}</button>)}</div>
    </DeleteConfirmation>}
    {dayDelete.dialog}
  </div>;
}

/** Paste a workout note, then review the parsed program in the normal Program builder before saving. */
function NoteImport({ trainingDays, onCancel, onReady }: { trainingDays: string[]; onCancel: () => void; onReady: (draft: SavedProgram) => void }) {
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const next = () => {
    const draft = noteToProgram(text, newId('prog'), () => newId('day'), trainingDays);
    if (!draft) { setError('No exercises found. Number each exercise (for example "1. Bench Press") and list working sets like "20 kg x 8".'); return; }
    onReady(draft);
  };
  return <div>
    <PageBar title="Import from notes" backLabel="Back to programs" onBack={onCancel}/>
    <p className="ch-about">Paste your workout note. Day headings (Push day, Leg day), numbered exercises and working sets such as <b>20 kg x 8</b> or <b>Bar + 25 kg x 10</b> become a program. Warm-up sets are skipped; the heaviest working weight is used.</p>
    <label className="k-field ch-after"><span className="k-label">Workout note</span><textarea className="k-input ch-note" aria-invalid={error ? true : undefined} value={text} maxLength={20000} rows={12} onChange={event => { setText(event.target.value); setError(''); }} placeholder={'PUSH DAY\n1. Smith Machine Bench Press\nWorking set:\nBar + 25 kg x 8\nBar + 25 kg x 10'}/></label>
    {error && <p className="k-error ch-after" role="alert">{error}</p>}
    <div className="k-dock"><button type="button" className="pq-button is-primary" disabled={!text.trim()} onClick={next}>Review program</button></div>
  </div>;
}
