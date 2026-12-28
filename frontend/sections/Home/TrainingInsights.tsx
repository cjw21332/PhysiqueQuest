'use client';

import { useState, type ReactNode } from 'react';
import { useAnalytics } from '../../hooks/useAnalytics';
import type { AnalyticsRange } from '../../lib/api';
import { Bars, compact, dayTick, Delta, Radar, RangeSwitch, Spark, TrendLine } from '../../components/Charts';
import MuscleBody from '../../components/MuscleBody';
import { REGION_GROUP, regionColor } from '../../lib/muscleRegions';
import { localDate } from '../../lib/progressDates';
import { titleCase } from '../../lib/titleCase';

type Props = { range: AnalyticsRange; onRange: (range: AnalyticsRange) => void; unit: string };
const KG_PER_LB = 0.45359237;
const inUnit = (kg: number, unit: string) => Math.round((unit === 'lb' ? kg / KG_PER_LB : kg) * 10) / 10;
const short = (day: string) => localDate(day)!.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
const long = (day: string, bucket: string) => bucket === 'week' ? `Week of ${short(day)}` : localDate(day)!.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
const plural = (count: number, word: string) => `${count.toLocaleString()} ${word}${count === 1 ? '' : 's'}`;
const percent = (now: number, before: number) => before > 0 ? Math.round((now - before) / before * 100) : null;

function Panel({ title, note, state, children, ...range }: { title: string; note?: string; range: AnalyticsRange; onRange: Props['onRange']; state: { data: unknown; error: string; refresh: () => unknown }; children: ReactNode }) {
  return <section className="k-block" aria-label={title}>
    <div className="k-head"><h2>{title}</h2></div>
    <RangeSwitch label={`${title} period`} value={range.range} onChange={range.onRange}/>
    <div className="jn-gap-block">{state.data ? children : state.error ? <p role="alert" className="k-notice is-danger">{title} could not load. <button type="button" className="k-text" onClick={() => void state.refresh()}>Try again</button></p> : <p role="status" className="k-note">Loading…</p>}</div>
    {note && <p className="k-note">{note}</p>}
  </section>;
}

export function VolumeInsight({ range, onRange, unit }: Props) {
  const state = useAnalytics('training', range), data = state.data;
  return <Panel title="Training volume" range={range} onRange={onRange} state={state}>{data && (data.totals.sets === 0 ? <p className="k-empty">No sets logged in this period.</p> : <>
    <p className="k-figure">{compact(inUnit(data.totals.volumeKg, unit))} <small>{unit} lifted</small></p>
    <Delta change={percent(data.totals.volumeKg, data.previous.volumeKg)} unit="%"/>
    <Bars label={`Training volume per ${data.bucket}: ${data.buckets.filter(row => row.sets).map(row => `${long(row.start, data.bucket)}, ${inUnit(row.volumeKg, unit).toLocaleString()} ${unit}`).join('; ')}.`}
      bars={data.buckets.map(row => ({ tick: dayTick(localDate(row.start)!, data.buckets.length), value: inUnit(row.volumeKg, unit), tip: <><b>{inUnit(row.volumeKg, unit).toLocaleString()} {unit}</b><span>{long(row.start, data.bucket)}</span><span>{plural(row.sets, 'set')}</span></> }))}/>
    <p className="k-note">{plural(data.totals.sessions, 'workout')} · {plural(data.totals.sets, 'set')}</p>
  </>)}</Panel>;
}

export function MuscleInsight({ range, onRange, unit, female }: Props & { female: boolean }) {
  const state = useAnalytics('training', range), data = state.data;
  const [picked, setPicked] = useState('');
  const muscle = data?.muscles.find(row => row.muscle === picked) ?? data?.muscles[0];
  const part = (row: { muscles: { muscle: string; sets: number }[] }) => row.muscles.find(item => item.muscle === muscle?.muscle)?.sets ?? 0;
  return <Panel title="Muscles trained" range={range} onRange={onRange} state={state} note={muscle ? 'Shows sets logged, not recovery. Each exercise counts toward its main muscle.' : undefined}>{data && (!muscle ? <p className="k-empty">No sets logged in this period.</p> : <>
    <p className="k-figure">{data.totals.sets} <small>{data.totals.sets === 1 ? 'set' : 'sets'}</small></p>
    <Delta change={data.previous.sets ? data.totals.sets - data.previous.sets : null} unit={Math.abs(data.totals.sets - data.previous.sets) === 1 ? ' set' : ' sets'}/>
    <MuscleBody parts={data.map} describe={slug => { const sets = data.map.filter(row => row.slug === slug).reduce((sum, row) => sum + row.sets, 0); return sets ? plural(sets, 'set') : 'not trained in this period'; }}
      onPick={slug => setPicked(REGION_GROUP[slug])} focus={picked ? Object.keys(REGION_GROUP).filter(slug => REGION_GROUP[slug] === picked) : undefined} female={female} label={`Muscles by sets: ${data.muscles.map(row => `${row.muscle} ${row.sets}`).join(', ')}.`}/>
    <p className="ch-scale">Stronger color, more sets</p>
    <div className="k-group ch-list" role="group" aria-label="Choose a muscle to chart">{data.muscles.map(row => <button type="button" className="k-row" key={row.muscle} aria-pressed={row === muscle} onClick={() => setPicked(row.muscle)}><i className="ch-dot" style={{ background: regionColor('', Math.max(1, ...data.map.filter(part => REGION_GROUP[part.slug] === row.muscle).map(part => part.intensity))) }} aria-hidden="true"/><span className="k-grow"><strong>{row.muscle}</strong></span><span className="k-end">{plural(row.sets, 'set')}<br/><small>{inUnit(row.volumeKg, unit).toLocaleString()} {unit}</small></span></button>)}</div>
    {data.muscles.some(row => row.estimated) && <p className="k-note">Some muscles are estimated from exercise names.</p>}
    <div className="k-head jn-gap-block"><h3>{muscle.muscle} sets per {data.bucket}</h3><span>{Math.round(muscle.share)}% of all sets</span></div>
    <Bars label={`${muscle.muscle} sets per ${data.bucket}: ${data.buckets.filter(row => row.sets).map(row => `${long(row.start, data.bucket)}, ${part(row)} of ${row.sets}`).join('; ')}.`}
      bars={data.buckets.map(row => ({ tick: dayTick(localDate(row.start)!, data.buckets.length), value: part(row), rest: row.sets - part(row), tip: <><b>{plural(part(row), 'set')}</b><span>{long(row.start, data.bucket)}</span><span>{row.sets} in total</span></> }))}/>
    <p className="ch-key" aria-hidden="true"><span><i style={{ background: 'var(--green)' }}/>{muscle.muscle}</span><span><i/>Other muscles</span></p>
    {data.balance.some(row => row.value > 0) && <><div className="k-head jn-gap-block"><h3>Movement balance</h3></div>
      <Radar values={data.balance.map(row => row.share)} labels={data.balance.map(row => `${row.label} ${Math.round(row.share)}%`)} label={`Share of sets: ${data.balance.map(row => `${row.label} ${Math.round(row.share)}%`).join(', ')}.`}/>
      <dl className="ch-balance">{data.balance.map(row => <div key={row.label}><dt>{row.label}</dt><dd>{Math.round(row.share)}%</dd></div>)}</dl></>}
  </>)}</Panel>;
}

export function StrengthInsight({ range, onRange, unit }: Props) {
  const state = useAnalytics('strength', range);
  const [picked, setPicked] = useState('');
  const lifts = state.data?.exercises.filter(row => row.bestOneRepMaxKg !== null) ?? [];
  const lift = lifts.find(row => row.exerciseId === picked) ?? lifts[0];
  const curve = (row: typeof lift) => row.points.filter(point => point.estimatedOneRepMaxKg !== null);
  return <Panel title="Estimated 1-rep max" range={range} onRange={onRange} state={state} note={lift ? 'Estimated from sets of 12 reps or fewer. Not a tested max.' : undefined}>{state.data && (!lift ? <p className="k-empty">No weighted sets logged in this period.</p> : <>
    <p className="jn-muted">{titleCase(lift.name)}</p>
    <p className="k-figure">{inUnit(lift.bestOneRepMaxKg!, unit)} <small>{unit}</small></p>
    <Delta change={lift.previousBestOneRepMaxKg === null ? null : Math.round((inUnit(lift.bestOneRepMaxKg!, unit) - inUnit(lift.previousBestOneRepMaxKg, unit)) * 10) / 10} unit={` ${unit}`}/>
    {curve(lift).length > 1 ? <TrendLine unit={unit} label={`${titleCase(lift.name)}, estimated 1-rep max: ${curve(lift).map(point => `${long(point.date, state.data!.bucket)}, ${inUnit(point.estimatedOneRepMaxKg!, unit)} ${unit}`).join('; ')}.`}
      points={curve(lift).map(point => ({ tick: short(point.date), value: inUnit(point.estimatedOneRepMaxKg!, unit), tip: `${long(point.date, state.data!.bucket)} · top set ${point.topLoadKg === null ? 'not weighted' : `${inUnit(point.topLoadKg, unit)} ${unit}`} · ${plural(point.totalReps, 'rep')}` }))}/> : <p className="k-note">Train this lift again to see a trend.</p>}
    {lifts.length > 1 && <div className="k-group ch-list" role="group" aria-label="Choose a lift to chart">{lifts.slice(0, 6).map(row => <button type="button" className="k-row" key={row.exerciseId} aria-pressed={row === lift} onClick={() => setPicked(row.exerciseId)}><span className="k-grow"><strong>{titleCase(row.name)}</strong><small>{plural(row.days, 'session')}</small></span>{curve(row).length > 1 && <Spark width={72} height={28} values={curve(row).map(point => point.estimatedOneRepMaxKg!)}/>}<span className="k-end">{inUnit(row.bestOneRepMaxKg!, unit)} {unit}</span></button>)}</div>}
  </>)}</Panel>;
}
