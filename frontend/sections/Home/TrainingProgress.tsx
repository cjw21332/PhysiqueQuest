'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { api, type ExerciseRecord, type WorkoutSessionRecord } from '../../lib/api';
import { exerciseAnalytics, groupSets } from '../../lib/trainingProgress';
import { titleCase } from '../../lib/titleCase';
import { useCoachPlan } from '../../hooks/useCoachPlan';
import { muscleNames, resolveProgressMuscles } from '../../lib/progressMuscles';
import Sheet from '../../components/Sheet';
import { TrendLine } from '../../components/Charts';
import { Icon } from './icons';
import { useRouter } from 'next/navigation';

type Picker = 'day' | 'exercise' | 'muscle' | 'muscleExercise';
type Option = { value: string; label: string; detail?: string };

function ExerciseAnalytics({ workouts, id, name }: { workouts: WorkoutSessionRecord[]; id: string; name: string }) {
  const [metric, setMetric] = useState<'load' | 'reps' | 'volume'>('load');
  const [volumeView, setVolumeView] = useState<'total' | 'set'>('total');
  const volumeMenu = useRef<HTMLDetailsElement>(null);
  const history = exerciseAnalytics(workouts, id);
  if (!history.length) return <p className="k-empty">No completed working sets logged for this exercise yet.</p>;
  const latest = history[history.length - 1];
  const recordedSets = history.flatMap(row => row.sets).filter(set => (set.loadKg ?? 0) > 0);
  const recentUnits = [...recordedSets].reverse().map(set => set.loadUnit).filter((value): value is 'kg' | 'lbs' => value === 'kg' || value === 'lbs');
  const counts = { kg: recentUnits.filter(value => value === 'kg').length, lbs: recentUnits.filter(value => value === 'lbs').length };
  const unit = counts.kg === counts.lbs ? recentUnits[0] ?? 'kg' : counts.lbs > counts.kg ? 'lbs' : 'kg';
  const convert = (kg: number) => unit === 'lbs' ? kg / 0.45359237 : kg;
  const fmt = (value: number) => new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 }).format(value);
  const weighted = history.filter(row => row.maxLoad !== null);
  const useLoad = metric === 'load' && weighted.length > 0;
  const useVolume = metric === 'volume' && weighted.length > 0;
  const series: { date: string; value: number; set?: number }[] = useVolume
    ? volumeView === 'total'
      ? weighted.map(row => ({ date: row.date, value: convert(row.volumeKg!) }))
      : weighted.map(row => {
        const bestSet = [...row.sets].sort((a, b) => a.setIndex - b.setIndex).map((set, index) => ({ set, number: index + 1 })).filter(({ set }) => typeof set.loadKg === 'number' && set.loadKg > 0).reduce((best, candidate) => candidate.set.loadKg! * candidate.set.reps > best.set.loadKg! * best.set.reps ? candidate : best);
        return { date: row.date, set: bestSet.number, value: convert(bestSet.set.loadKg! * bestSet.set.reps) };
      })
    : (useLoad ? weighted : history).map(row => ({ date: row.date, value: useLoad ? convert(row.maxLoad!) : row.maxReps }));
  const best = weighted.length ? Math.max(...weighted.map(row => row.maxLoad!)) : null;
  const previous = series.at(-2), current = series.at(-1)!;
  const change = previous ? current.value - previous.value : null;
  const date = (value: string) => new Date(value).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  const measure = useVolume ? `${unit} × reps` : useLoad ? unit : 'reps';
  const chartTitle = useVolume ? volumeView === 'total' ? 'Total volume per workout' : 'Best set per workout' : useLoad ? 'Heaviest working set' : 'Most reps in a set';
  const pointLabel = (point: typeof current) => `${date(point.date)}${point.set ? `, set ${point.set}` : ''}`;
  const missingLoad = history.some(row => row.sets.some(set => typeof set.loadKg !== 'number' || set.loadKg <= 0));
  return <div className="jn-analytics k-block">
    <div className="k-head"><h4>{titleCase(name)}</h4><span>{history.length} {history.length === 1 ? 'session' : 'sessions'}</span></div>
    <div className="jn-stats"><div><span>{best === null ? 'Most reps in a set' : 'Best working load'}</span><strong>{best === null ? fmt(Math.max(...history.map(row => row.maxReps))) + ' reps' : fmt(convert(best)) + ' ' + unit}</strong></div><div><span>Latest session</span><strong>{date(latest.date)}</strong></div></div>
    {weighted.length > 0 && <div className="k-seg jn-space" role="group" aria-label="Chart measure"><button type="button" aria-pressed={useLoad} onClick={() => setMetric('load')}>Weight</button><button type="button" aria-pressed={metric === 'reps'} onClick={() => setMetric('reps')}>Reps</button><button type="button" aria-pressed={useVolume} onClick={() => setMetric('volume')}>Volume</button></div>}
    {useVolume && <div className="jn-volume"><span id="volume-filter-label">Show volume</span><details ref={volumeMenu} className="jn-volume-menu" onKeyDown={event => { if (event.key === 'Escape') { event.preventDefault(); if (volumeMenu.current) { volumeMenu.current.open = false; volumeMenu.current.querySelector('summary')?.focus(); } } }}><summary aria-labelledby="volume-filter-label volume-filter-value"><span id="volume-filter-value">{volumeView === 'total' ? 'Total per workout' : 'Best set per workout'}</span><Icon name="chevron-down" size={18}/></summary><div className="jn-volume-options" aria-label="Volume options">{([{ value: 'total', label: 'Total per workout' }, { value: 'set', label: 'Best set per workout' }] as const).map(option => <button type="button" key={option.value} aria-pressed={volumeView === option.value} onClick={() => { setVolumeView(option.value); if (volumeMenu.current) { volumeMenu.current.open = false; volumeMenu.current.querySelector('summary')?.focus(); } }}><span>{option.label}</span>{volumeView === option.value && <Icon name="check" size={18}/>}</button>)}</div></details></div>}
    <div className="jn-trend"><div className="k-head"><strong>{chartTitle}</strong><span>{measure}</span></div>
      {useVolume && missingLoad && <p className="jn-muted">Sets without a recorded weight are excluded.</p>}
      {new Set(series.map(point => new Date(point.date).toDateString())).size < 2 ? <><strong>{fmt(current.value)} {measure}</strong><p className="jn-muted">Log more sessions to see a trend.</p></> : <><p className="jn-delta">{change === 0 ? 'No change' : `${change! > 0 ? '+' : '−'}${fmt(Math.abs(change!))} ${measure}`} <span>from previous {useLoad ? 'weighted session' : 'session'}</span></p><TrendLine unit={measure} label={`${titleCase(name)}, ${useVolume ? chartTitle.toLowerCase() : useLoad ? 'heaviest working load by session' : 'most reps by session'}: ${series.map(point => `${pointLabel(point)}, ${fmt(point.value)} ${measure}`).join('; ')}.`} points={series.map(point => ({ value: point.value, time: Date.parse(point.date), tick: new Date(point.date).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }), tip: pointLabel(point) }))}/></>}
    </div>
    <div className="jn-sessions"><h5>Recent sessions</h5><div className="k-group">{history.slice(-5).reverse().map((point, index) => <div className="jn-session" key={`${point.date}-${index}`}><strong>{date(point.date)}</strong><span>{groupSets(point.sets.map(set => `${set.reps}${set.loadValue != null ? ` at ${fmt(set.loadValue)} ${set.loadUnit ?? 'kg'}` : set.loadKg != null && set.loadKg > 0 ? ` at ${fmt(set.loadKg)} kg` : ' reps'}`))}</span>{point.sets.some(set => set.barWeightKg !== undefined) && <small>Loads include an estimated bar.</small>}{point.volumeKg !== null && <small>Volume {fmt(convert(point.volumeKg))} {unit}</small>}</div>)}</div></div>
  </div>;
}

function SelectionDialog({ title, options, onSelect, onClose }: { title: string; options: Option[]; onSelect: (value: string) => void; onClose: () => void }) {
  return <Sheet title={title} onClose={onClose}>
    <div>{options.length ? options.map(option => <button type="button" className="pq-action" key={option.value} onClick={() => onSelect(option.value)}><span className="jn-grow"><strong>{option.label}</strong>{option.detail && <small>{option.detail}</small>}</span><Icon name="chevron-right" size={18}/></button>) : <p>No choices available in your current program.</p>}</div>
  </Sheet>;
}

export default function TrainingProgress({ workouts, tab }: { workouts: WorkoutSessionRecord[]; tab: 'exercise' | 'muscle' }) {
  const router = useRouter();
  const [selected, setSelected] = useState('');
  const [muscle, setMuscle] = useState('');
  const [dayIndex, setDayIndex] = useState<number | null>(null);
  const [picker, setPicker] = useState<Picker | null>(null);
  const [catalog, setCatalog] = useState<Record<string, ExerciseRecord>>({});
  const { plan, error: planError, loading, refresh: refreshPlan } = useCoachPlan();
  const days = useMemo(() => {
    const groups = (plan?.days ?? []).map(day => ({ index: day.index, name: day.name, title: day.title, exercises: day.isWorkoutDay ? day.exercises.map(exercise => ({ exerciseId: exercise.exerciseId, name: exercise.name, targetMuscle: exercise.targetMuscle ?? '', group: exercise.group ?? '' })) : [] }));
    for (const workout of workouts) {
      if (workout.status !== 'completed') continue;
      const index = workout.dayIndex ?? (workout.scheduledDate && /^\d{4}-\d{2}-\d{2}$/.test(workout.scheduledDate) ? (new Date(`${workout.scheduledDate}T12:00:00Z`).getUTCDay() + 6) % 7 : undefined);
      const group = groups.find(day => day.index === index);
      if (!group) continue;
      const completed = new Set((workout.sets ?? []).filter(set => set.status === 'completed' && (!set.setType || set.setType === 'normal') && set.reps > 0).map(set => set.exerciseId));
      for (const exercise of workout.exercises ?? []) {
        if (completed.has(exercise.exerciseId) && !group.exercises.some(item => item.exerciseId === exercise.exerciseId)) group.exercises.push({ exerciseId: exercise.exerciseId, name: exercise.name, targetMuscle: '', group: '' });
      }
    }
    return groups.filter(day => day.exercises.length);
  }, [plan, workouts]);
  // Opens on what was trained last, so there is progress to see before anything is picked.
  const recent = useMemo(() => [...workouts].filter(workout => workout.status === 'completed').sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt)).flatMap(workout => (workout.sets ?? []).filter(set => set.status === 'completed').map(set => set.exerciseId)), [workouts]);
  const lastTrained = (ids: string[]) => recent.find(id => ids.includes(id)) ?? ids[0] ?? '';
  const latestId = lastTrained(days.flatMap(item => item.exercises.map(exercise => exercise.exerciseId)));
  const day = days.find(item => item.index === dayIndex) ?? days.find(item => item.exercises.some(exercise => exercise.exerciseId === latestId));
  const exerciseIds = useMemo(() => [...new Set(days.flatMap(item => item.exercises.map(exercise => exercise.exerciseId)))].filter(id => !id.startsWith('personal-')).sort(), [days]);
  const idsKey = JSON.stringify(exerciseIds);
  useEffect(() => {
    let active = true;
    const ids: string[] = JSON.parse(idsKey);
    async function load() {
      for (let index = 0; index < ids.length; index += 4) {
        const batch = await Promise.allSettled(ids.slice(index, index + 4).map(id => api.getExercise(id)));
        if (!active) return;
        setCatalog(current => {
          const next = { ...current };
          batch.forEach((result, offset) => { if (result.status === 'fulfilled') next[ids[index + offset]] = result.value; });
          return next;
        });
      }
    }
    void load();
    return () => { active = false; };
  }, [idsKey]);
  const programExercises = useMemo(() => {
    const map = new Map<string, { id: string; name: string; muscles: string }>();
    for (const item of days) for (const exercise of item.exercises) {
      const previous = map.get(exercise.exerciseId);
      map.set(exercise.exerciseId, { id: exercise.exerciseId, name: exercise.name, muscles: `${previous?.muscles ?? ''} ${exercise.targetMuscle ?? ''} ${exercise.group ?? ''}` });
    }
    return [...map.values()];
  }, [days]);
  const classified = programExercises.map(row => {
    const detail = catalog[row.id];
    const targets = detail?.targetMuscles?.length ? detail.targetMuscles : [row.muscles];
    return { ...row, ...resolveProgressMuscles(row.name, targets) };
  });
  const group = muscle || classified.find(row => row.id === latestId)?.muscles[0] || (classified.length ? 'Other' : '');
  const matching = classified.filter(row => group === 'Other' ? !row.muscles.length : row.muscles.includes(group as typeof muscleNames[number]));
  const visible = tab === 'muscle' ? matching : (day?.exercises ?? []).map(exercise => ({ id: exercise.exerciseId, name: exercise.name }));
  const chosen = visible.find(row => row.id === selected) ?? visible.find(row => row.id === lastTrained(visible.map(item => item.id)));
  const chosenName = chosen ? titleCase(chosen.name) : 'Choose an exercise', dayName = day ? `${titleCase(day.name)}: ${titleCase(day.title)}` : 'Choose a workout day';
  const options: Option[] = picker === 'day' ? days.map(item => ({ value: String(item.index), label: `${titleCase(item.name)}: ${titleCase(item.title)}`, detail: `${item.exercises.length} ${item.exercises.length === 1 ? 'Exercise' : 'Exercises'}` })) : picker === 'muscle' ? [...([...muscleNames].sort((a, b) => a.localeCompare(b)) as string[]), 'Other'].filter(name => classified.some(row => name === 'Other' ? !row.muscles.length : row.muscles.includes(name as typeof muscleNames[number]))).map(name => ({ value: name, label: name })) : (picker === 'exercise' ? day?.exercises.map(item => ({ value: item.exerciseId, label: titleCase(item.name) })) : matching.map(item => ({ value: item.id, label: titleCase(item.name), detail: item.estimated ? 'Estimated muscle group' : undefined }))) ?? [];
  function choose(value: string) {
    if (picker === 'day') { setDayIndex(Number(value)); setSelected(''); setPicker(null); }
    else if (picker === 'muscle') { setMuscle(value); setSelected(''); setPicker(null); }
    else { setSelected(value); setPicker(null); }
  }
  return <section className="jn-training" aria-label="Training progress">
    <div className="k-head"><h3>{tab === 'exercise' ? 'Exercise progress' : 'Muscle progress'}</h3></div>
    {planError && <p role="alert">Your current program could not be loaded. Showing available workout history. <button type="button" className="k-text" onClick={() => void refreshPlan()}>Try again</button></p>}
    {loading && !plan && !days.length ? <p>Loading your program…</p> : !days.length ? <div className="k-empty"><strong>No exercises yet</strong>Start a workout in Coach to see progress here.<br/><button type="button" className="k-text" onClick={() => router.push('/coach')}>Open Coach</button></div> : <>
      {tab === 'exercise' ? <><span className="k-label jn-label">Workout day</span><button type="button" className="k-input jn-select" aria-label={`Workout day: ${dayName}`} onClick={() => setPicker('day')}><span>{dayName}</span><Icon name="chevron-down" size={18}/></button><span className="k-label jn-label">Exercise</span><button type="button" className="k-input jn-select" disabled={!day} aria-label={`Exercise: ${chosenName}`} onClick={() => setPicker('exercise')}><span>{chosenName}</span><Icon name="chevron-down" size={18}/></button></> : <><span className="k-label jn-label">Muscle group</span><button type="button" className="k-input jn-select" aria-label={`Muscle group: ${group || 'Choose a muscle group'}`} onClick={() => setPicker('muscle')}><span>{group || 'Choose a muscle group'}</span><Icon name="chevron-down" size={18}/></button><span className="k-label jn-label">Exercise</span><button type="button" className="k-input jn-select" disabled={!matching.length} aria-label={`Exercise: ${chosenName}`} onClick={() => setPicker('muscleExercise')}><span>{chosenName}</span><Icon name="chevron-down" size={18}/></button>{group && !matching.length && <p className="k-note">No exercises for this muscle are assigned in your current program.</p>}</>}
      {chosen && <ExerciseAnalytics key={chosen.id} workouts={workouts} id={chosen.id} name={chosen.name} />}
    </>}
    {recent.length > 0 && <p className="k-note jn-gap">Counts completed working sets only.{tab === 'muscle' && ' Some muscle groups are estimated from exercise names.'}</p>}
    {picker && <SelectionDialog key={picker} title={picker === 'day' ? 'Choose a workout day' : picker === 'muscle' ? 'Choose a muscle group' : 'Choose an exercise'} options={options} onSelect={choose} onClose={() => setPicker(null)} />}
  </section>;
}
