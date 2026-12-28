'use client';
import AdditionalNutrition from '../Scan/AdditionalNutrition';
import { titleCase } from '../../lib/titleCase';

import { useEffect, useMemo, useState } from 'react';
import type { FoodEntry } from './types';
import { nutritionTargets as defaultTargets } from './types';
import { Icon } from '../Home/icons';
import { nutrientLabel } from './nutrientTotal';
import { summarizeHistory } from './nutritionPresentation';
import { useActivity } from '../../hooks/useActivity';
import PageBar from '../../components/PageBar';
import { Bars, dayTick, Delta, PartsBar, RangeSwitch } from '../../components/Charts';
import { useAnalytics } from '../../hooks/useAnalytics';
import type { AnalyticsRange } from '../../lib/api';
import { localDate, localDateString } from '../../lib/progressDates';
import { targetZone } from '../../lib/chartGeometry';

// Whole weeks for the longer ranges, as in the analytics endpoint.
const rangeDays: Record<AnalyticsRange, number> = { '7D': 7, '30D': 30, '90D': 91, '1Y': 364 };
const macroColors = { protein: 'var(--green)', carbs: 'var(--chart-carbs)', fat: 'var(--chart-fat)' };
const dayLabel = (date: string) => localDate(date)!.toLocaleDateString([], { month: 'short', day: 'numeric' });
const evidenceLabel = (value?: string) => ({ user_confirmed: 'User confirmed', visually_identified: 'Visually identified', estimated: 'Estimated', unknown: 'Unknown' }[value ?? 'unknown'] ?? 'Unknown');
export default function FoodHistory({ meals, onBack, targets: nutritionTargets = defaultTargets, previousCalorieTarget = null, backLabel = 'Back to Nutrition' }: { meals: FoodEntry[]; onBack: () => void; targets?: typeof defaultTargets; previousCalorieTarget?: number | null; backLabel?: string }) {
  const [range, setRange] = useState<AnalyticsRange>('7D');
  const [openedDate, setOpenedDate] = useState<string | null>(null);
  const [today, setToday] = useState(() => new Date());
  const { activity, loading: accountLoading } = useActivity();
  const previous = useAnalytics('nutrition', range).data;
  useEffect(() => {
    const next = new Date(today); next.setHours(24, 0, 0, 100);
    const timer = window.setTimeout(() => setToday(new Date()), Math.max(1, next.getTime() - Date.now()));
    return () => window.clearTimeout(timer);
  }, [today]);
  const accountDate = activity.accountCreatedAt ? new Date(activity.accountCreatedAt) : null;
  const validAccountDate = accountDate && Number.isFinite(accountDate.getTime()) && accountDate.getTime() <= today.getTime() ? activity.accountCreatedAt : null;
  const summary = useMemo(() => summarizeHistory(meals, rangeDays[range], today, rangeDays[range] > 30 ? validAccountDate : undefined), [meals, range, today, validAccountDate]);
  const visibleMeals = summary.visible.filter(entry => !!entry.date);
  const days = summary.daily;
  const weekly = rangeDays[range] > 30, step = weekly ? 7 : 1;
  // Weekly bars average the days with known calories, so they compare with the daily target.
  const bars = Array.from({ length: Math.ceil(days.length / step) }, (_, index) => days.slice(index * step, (index + 1) * step)).map(group => {
    const known = group.flatMap(day => day.count && day.calories !== null ? [day.calories] : []);
    const value = known.length ? Math.round(known.reduce((sum, kcal) => sum + kcal, 0) / known.length) : 0;
    const name = weekly ? `Week of ${dayLabel(group[0].date)}` : dayLabel(group[0].date);
    return { tick: dayTick(localDate(group[0].date)!, days.length), value, name, amount: known.length ? `${value.toLocaleString()} kcal` : group.some(day => day.count) ? 'Incomplete' : 'No meals saved' };
  });
  const zones = bars.map(bar => bar.value ? targetZone(bar.value, nutritionTargets.calories) : null);
  // Today is still going, so it is not judged yet.
  const finished = days.filter(day => day.count && day.calories !== null && day.date !== localDateString(today));
  const knownDays = finished.length, nearDays = finished.filter(day => targetZone(day.calories!, nutritionTargets.calories) === 'near').length;
  const records = days.filter(day => day.count > 0).slice().reverse();
  const change = summary.average !== null && previous?.previousAverageCalories ? summary.average - previous.previousAverageCalories : null;
  const difference = summary.average === null ? null : nutritionTargets.calories - summary.average;
  return <div className="k-page k-enter">
    <PageBar title="Food history" onBack={onBack} backLabel={backLabel}/>
    <div><RangeSwitch label="History period" value={range} onChange={value => { setRange(value); setOpenedDate(null); }}/></div>
    {weekly && accountLoading ? <p className="k-note k-block" role="status">Loading account history…</p> : visibleMeals.length === 0 ? <section className="k-empty"><h3><strong>No meals saved</strong></h3>{weekly && !validAccountDate && <p>Account creation date unavailable; showing the full period.</p>}</section> : <>
      <section className="k-block" aria-label="Intake summary">
        <div className="k-head"><h3>Average daily intake</h3></div>
        <p className="k-note">Based on {records.length} {records.length === 1 ? 'day' : 'days'} with saved meals</p>
        <p className="k-figure sn-average">{summary.average?.toLocaleString() ?? 'Incomplete'} {summary.average !== null && <small>kcal / day</small>}</p>
        {change !== null && <Delta change={change} unit=" kcal"/>}
        {difference !== null && <p className="sn-remaining">{Math.abs(difference).toLocaleString()} kcal {difference >= 0 ? 'below' : 'above'} your {nutritionTargets.calories.toLocaleString()} kcal target</p>}
        <p className="sn-small">Logged meals may not represent everything you ate.</p>
      </section>
      <section className="k-block" aria-labelledby="history-chart-title"><div className="k-head"><h3 id="history-chart-title">{weekly ? 'Average daily calories by week' : 'Daily calories'}</h3></div>
      {weekly && (days.length > 0 || !validAccountDate) &&<p className="sn-small">{weekly && days.length > 0 ? `${new Date(`${days[0].date}T12:00:00`).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })} to ${new Date(`${days[days.length - 1].date}T12:00:00`).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })}.` : ''}{weekly && !validAccountDate ? ' Account creation date unavailable; showing the full period.' : ''}</p>}
      {knownDays > 0 && <p className="ch-delta"><b>{nearDays} of {knownDays} {knownDays === 1 ? 'day' : 'days'}</b> near your target</p>}
      <div className="sn-chart"><Bars target={nutritionTargets.calories} previousTarget={previousCalorieTarget ?? undefined}
        label={`${weekly ? 'Average daily calories by week' : 'Calories by date'}. Daily target ${nutritionTargets.calories} kcal. ${previousCalorieTarget === null ? '' : `Previous target ${previousCalorieTarget} kcal, shown as a grey line. `}${bars.map(bar => `${bar.name}: ${bar.amount}`).join('; ')}.`}
        bars={bars.map((bar, index) => ({ tick: bar.tick, value: bar.value, tone: zones[index] === 'over' ? 'over' : zones[index] === 'below' ? 'soft' : 'main', tip: <><b>{bar.amount}</b><span>{bar.name}</span></> }))}/></div>
      <p className="ch-key">{([['below', 'Below', 'soft'], ['near', 'Near target', 'main'], ['over', 'Above', 'over']] as const).filter(([zone]) => zones.includes(zone)).map(([zone, name, tone]) => <span key={zone}><i className={`is-${tone}`}/>{name}</span>)}<span><i className="is-target"/>Target {nutritionTargets.calories.toLocaleString()} kcal</span>{previousCalorieTarget !== null && <span><i className="is-before"/>Previous target {previousCalorieTarget.toLocaleString()} kcal</span>}</p></section>
      <section className="k-block"><div className="k-head"><h3>Average macro split</h3></div><div className="ch-split">
        {summary.split.protein !== null && <PartsBar label={`Share of calories: protein ${summary.split.protein}%, carbs ${summary.split.carbs}%, fat ${summary.split.fat}%.`} parts={(['protein', 'carbs', 'fat'] as const).map(key => ({ value: summary.split[key] ?? 0, color: macroColors[key] }))}/>}
        <dl>{(['protein', 'carbs', 'fat'] as const).map((key, index) => { const before = previous?.split[index]?.previousShare; return <div key={key} data-macro={key}><i style={{ background: macroColors[key] }}/><dt>{key[0].toUpperCase() + key.slice(1)}</dt><dd>{summary.split[key] === null ? nutrientLabel(summary.grams[key], 'g total') : summary.split[key] + '%'}{before != null && <small>{Math.round(before)}% before</small>}</dd></div>; })}</dl>
      </div></section>
      <div className="sn-nutrients"><AdditionalNutrition entries={visibleMeals}/></div>
      <section className="k-block"><div className="k-head"><h3>Meal records</h3></div><ul className="k-group sn-records">{records.map(day => <li key={day.date}><button type="button" className="k-row" aria-expanded={openedDate === day.date} onClick={() => setOpenedDate(current => current === day.date ? null : day.date)}><span className="k-grow"><strong>{dayLabel(day.date)}</strong><small>{day.count} {day.count === 1 ? 'food' : 'foods'} logged</small></span><span className="k-end"><strong>{nutrientLabel(day.calories, 'kcal')}</strong></span><Icon name={openedDate === day.date ? 'chevron-down' : 'chevron-right'} size={16}/></button>{openedDate === day.date && <ul>{visibleMeals.filter(entry => entry.date === day.date).map(entry => <li key={entry.id}><span>{entry.meal} · {titleCase(entry.name)}<small>{[entry.source, entry.detail, entry.time].filter(Boolean).join(' · ')}<br/>Protein {nutrientLabel(entry.protein, 'g')} · Carbs {nutrientLabel(entry.carbs, 'g')} · Fat {nutrientLabel(entry.fat, 'g')}{entry.estWeightG != null && ' · ' + entry.estWeightG + ' g'}{entry.foodEvidence && <><br/>Food: {evidenceLabel(entry.foodEvidence.name)} · Quantity: {evidenceLabel(entry.foodEvidence.quantity)}<br/>Preparation: {entry.preparation || 'Not specified'} ({evidenceLabel(entry.foodEvidence.preparation)}) · Added oil or fat: {entry.addedOil || 'Not specified'} ({evidenceLabel(entry.foodEvidence.added_oil)})</>}</small></span><b>{nutrientLabel(entry.calories, 'kcal')}</b></li>)}</ul>}</li>)}</ul></section>
    </>}
  </div>;
}
