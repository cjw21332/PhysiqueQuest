'use client';
import { Icon } from '../Home/icons';
import { nutrientTotal, nutrientLabel } from '../Scan/nutrientTotal';

import { useEffect, useRef, useState } from 'react';
import { api } from '../../lib/api';
import type { DietaryPlan as Plan } from '../../hooks/useNutrition';
import type { Profile } from '../Home/types';
import type { FoodEntry } from './types';
import PageBar from '../../components/PageBar';
import { IconTile } from '../../components/Tone';

const initial: Plan = { goal: 'Maintenance', calories: 2300, protein: 30, carbs: 45, fat: 25 };
const goals = ['Clean Bulk', 'Weight Loss', 'Maintenance', 'Hypertrophy'];
const presets = [{ name: 'High protein', values: [30, 45, 25] }, { name: 'Balanced', values: [25, 50, 25] }, { name: 'Low carb', values: [40, 20, 40] }];
const meals = [{ name: 'Breakfast', key: 'Breakfast', time: '7:30 to 8:30 AM', share: .22 }, { name: 'Lunch', key: 'Lunch', time: '12:30 to 1:30 PM', share: .30 }, { name: 'Afternoon snack', key: 'Snack', time: '4:30 PM', share: .16 }, { name: 'Dinner', key: 'Dinner', time: '7:30 to 8:30 PM', share: .32 }];
/** Goals are saved as "Clean Bulk"; only the label is sentence case. */
const goalLabel = (goal: string) => goal.charAt(0) + goal.slice(1).toLowerCase();
const AI_NOTE = 'Sends your age, measurements, gender, activity, goal and macros from the past week of confirmed food scans to our AI service. Check the result before saving; it is not medical advice.';
// Filipino staples; "lean" swaps lower-calorie options in for weight-loss plans.
const LOCAL_FOODS: [string, { base: string; lean: string }][] = [
  ['Protein', { base: 'itlog, chicken (tinola, inasal), bangus, galunggong, tokwa, monggo', lean: 'boiled itlog, skinless chicken tinola, paksiw or grilled isda, tokwa, monggo' }],
  ['Carbs', { base: 'kanin (try half brown rice), kamote, saba, mais, pandesal', lean: '1 cup kanin or less, kamote, boiled saba, mais' }],
  ['Vegetables', { base: 'malunggay, kangkong, pechay, sitaw, ampalaya, kalabasa', lean: 'half your plate: kangkong, pechay, sitaw, ampalaya, pinakbet without bagnet' }],
  ['Fruit', { base: 'saging, papaya, mangga, bayabas, pakwan', lean: 'papaya, bayabas, pakwan; keep mangga to a few slices' }],
];
const activities: Record<string, number> ={ Sedentary: 1.2, Light: 1.375, Moderate: 1.55, Active: 1.725, Athlete: 1.9 };
const offsets: Record<string, number> = { 'Clean Bulk': 300, 'Weight Loss': -450, Maintenance: 0, Hypertrophy: 500 };
export const planTargets = (plan: Plan) => ({ calories: plan.calories, protein: Math.round(plan.calories * plan.protein / 400), carbs: Math.round(plan.calories * plan.carbs / 400), fats: Math.round(plan.calories * plan.fat / 900) });

export default function DietaryPlan({ saved, profile, meals: loggedMeals, onBack, readOnly = false }: { readOnly?: boolean; saved: Plan | null; profile: Profile; meals: FoodEntry[]; onBack: () => void }) {
  const [draft, setDraft] = useState<Plan>(saved ?? initial);
  const [tab, setTab] = useState<'Active plan' | 'Custom goals' | 'Meals'>(saved ? 'Active plan' : 'Custom goals');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const hydrated = useRef(Boolean(saved));
  useEffect(() => { if (saved && !hydrated.current) { hydrated.current = true; setDraft(saved); setTab('Active plan'); } }, [saved]);
  const targets = planTargets(draft);
  const total = draft.protein + draft.carbs + draft.fat;
  const activity = draft.activity || profile.activity || 'Moderate';
  const weight = Number(profile.weight) * (profile.weightUnit === 'lbs' ? 0.453592 : 1);
  const height = profile.heightUnit === 'ft & in.' ? (Number(profile.height) * 12 + Number(profile.heightInches || 0)) * 2.54 : Number(profile.height);
  const age = Number(profile.age);
  const baseline = weight > 0 && height > 0 && age >= 18 && (profile.gender === 'Male' || profile.gender === 'Female') ? Math.round((10 * weight + 6.25 * height - 5 * age + (profile.gender === 'Male' ? 5 : -161)) * (activities[activity] || 1.55) / 10) * 10 : null;
  const delta = baseline ? draft.calories - baseline : null;
  const days = saved?.startedAt ? Math.max(1, Math.floor((Date.now() - new Date(saved.startedAt).getTime()) / 86400000) + 1) : null;
  const hasUnsavedChanges = !!saved && (['goal', 'calories', 'protein', 'carbs', 'fat', 'activity'] as const).some(key => (draft[key] ?? '') !== (saved[key] ?? ''));
  const recommend = async () => {
    setBusy(true); setMessage('');
    try { const { source, ...proposal } = await api.recommendDietaryPlan(); setDraft({ ...proposal, activity, startedAt: saved?.startedAt }); setTab('Custom goals'); setMessage(source === 'formula' ? 'AI is unavailable, so this is a formula estimate (Mifflin-St Jeor) from your profile. Review it, then save to apply your targets.' : 'AI recommendation ready to review. Save it to apply your targets.'); }
    catch (error) { setMessage(error instanceof Error ? error.message : 'Could not generate a recommendation.'); }
    finally { setBusy(false); }
  };
  const save = async () => {
    setBusy(true); setMessage('');
    try { const result = await api.setDietaryPlan(draft); hydrated.current = true; setDraft(result.dietaryPlan); setMessage('Plan saved.'); setTab('Active plan'); }
    catch (error) { setMessage(error instanceof Error ? error.message : 'Could not save your plan.'); }
    finally { setBusy(false); }
  };
  const macros = [['protein', 'Protein', targets.protein], ['carbs', 'Carbs', targets.carbs], ['fat', 'Fat', targets.fats]] as const;
  const suggest = <><button className="pq-button" type="button" disabled={readOnly || busy} onClick={() => void recommend()}>{busy ? 'Working…' : 'Suggest with AI'}</button><p className="sn-small">{AI_NOTE}</p></>;
  return <div className={`k-page k-enter${tab === 'Custom goals' ? ' sn-has-dock' : ''}`}>
    <PageBar title="Dietary plan" onBack={onBack} backLabel="Back to Nutrition"/>
    <div><div className="k-tabs" role="group" aria-label="Dietary plan sections">{(['Active plan', 'Custom goals', 'Meals'] as const).map(item => <button type="button" aria-pressed={tab === item} key={item} disabled={readOnly && item === 'Custom goals'} onClick={() => setTab(item)}>{item}</button>)}</div></div>
    {message && <p role="status" className="k-notice k-block">{message}</p>}
    {tab === 'Active plan' && <>
      <section className="k-block sn-stack">
        <div className="sn-row-split"><h2>{goalLabel(draft.goal)}</h2><span className="k-note">{hasUnsavedChanges ? 'Not saved yet' : days ? `Day ${days}` : saved ? '' : 'Draft'}</span></div>
        <p className="k-figure">{draft.calories.toLocaleString()} <small>kcal / day</small></p>
        {delta !== null && <p className="k-note">{delta === 0 ? 'Matches your estimated maintenance.' : `${Math.abs(delta)} kcal ${delta > 0 ? 'above' : 'below'} your estimated maintenance, about ${Math.abs(delta * 7 / 7700).toFixed(1)} kg ${delta > 0 ? 'gained' : 'lost'} a week.`}</p>}
        <MacroTrack plan={draft}/>
        <div className="sn-grams">{macros.map(([key, name, grams]) => <div key={key} data-macro={key}><small>{name} {draft[key]}%</small><strong>{grams} g</strong></div>)}</div>
        <button className="pq-button is-primary" type="button" disabled={readOnly} onClick={() => setTab('Custom goals')}>Edit targets</button>
        {suggest}
      </section>
      <section className="k-block" aria-labelledby="diet-local-heading"><div className="k-head"><h2 id="diet-local-heading">Local food ideas</h2></div>
        <ul className="k-group">{LOCAL_FOODS.map(([label, foods]) => <li key={label} data-group={label.toLowerCase()} className="k-row"><span className="k-grow"><strong>{label}</strong><small>{draft.goal === 'Weight Loss' ? foods.lean : foods.base}</small></span></li>)}</ul>
        <p className="sn-small">Food first. If you still miss your protein target, see the Supplement guide on the Food page. Ask a doctor first if you have a health condition.</p>
      </section>
    </>}
    {tab === 'Custom goals' && <>
      <section className="k-block sn-stack"><div className="k-head"><h2>Goal</h2></div>
        <div className="k-options" role="group" aria-label="Nutrition goal">{goals.map(goal => <button type="button" key={goal} className="k-option" aria-pressed={draft.goal === goal} onClick={() => setDraft({ ...draft, goal, calories: baseline ? Math.max(1000, Math.min(6000, baseline + offsets[goal])) : draft.calories })}><span className="k-grow"><strong>{goalLabel(goal)}</strong><small>{offsets[goal] === 0 ? 'Same as maintenance' : `${offsets[goal] > 0 ? '+' : '−'}${Math.abs(offsets[goal])} kcal a day`}</small></span><span className="k-tick" aria-hidden="true"><Icon name="check" size={14}/></span></button>)}</div>
        <label className="k-field"><span className="k-label">Activity level</span><select className="k-input" value={activity} onChange={event => setDraft({ ...draft, activity: event.target.value })}>{Object.keys(activities).map(item => <option key={item}>{item}</option>)}</select></label>
      </section>
      <section className="k-block sn-stack"><div className="k-head"><h2>Daily calories</h2></div>
        <div className="sn-stepper"><button type="button" className="k-icon sn-round" aria-label="Decrease calories" onClick={() => setDraft({ ...draft, calories: Math.max(1000, draft.calories - 100) })}><Icon name="minus" size={18}/></button><p className="k-figure">{draft.calories.toLocaleString()} <small>kcal / day</small></p><button type="button" className="k-icon sn-round" aria-label="Increase calories" onClick={() => setDraft({ ...draft, calories: Math.min(6000, draft.calories + 100) })}><Icon name="plus" size={18}/></button></div>
        <p className="sn-small">{baseline === null || delta === null ? 'Maintenance calories need an adult age, height, weight and a male or female setting in your profile.' : `Estimated maintenance ${baseline.toLocaleString()} kcal${delta === 0 ? '' : `, ${delta > 0 ? 'surplus' : 'deficit'} ${Math.abs(delta)} kcal a day`}. Actual needs vary.`}</p>
      </section>
      <section className="k-block sn-stack"><div className="k-head"><h2>Macro split</h2><span>% of calories</span></div>
        <div className="sn-presets" role="group" aria-label="Macro presets">{presets.map(preset => <button type="button" className="k-chip" key={preset.name} aria-pressed={preset.values.join() === [draft.protein, draft.carbs, draft.fat].join()} onClick={() => setDraft({ ...draft, protein: preset.values[0], carbs: preset.values[1], fat: preset.values[2] })}>{preset.name}</button>)}</div>
        <MacroTrack plan={draft}/>
        <div className="k-group">{macros.map(([key, name, grams]) => <div className="sn-macro-row" key={key} data-macro={key}><span><strong>{name}</strong><small>{grams} g a day</small></span><button type="button" className="k-icon sn-round" aria-label={`Decrease ${key} percentage`} onClick={() => setDraft({ ...draft, [key]: Math.max(1, draft[key] - 1) })}><Icon name="minus" size={18}/></button><input className="k-input" aria-label={`${key} percentage`} type="number" min="1" max="80" value={draft[key]} onChange={event => setDraft({ ...draft, [key]: Number(event.target.value) })}/><button type="button" className="k-icon sn-round" aria-label={`Increase ${key} percentage`} onClick={() => setDraft({ ...draft, [key]: Math.min(80, draft[key] + 1) })}><Icon name="plus" size={18}/></button></div>)}</div>
        {total !== 100 && <p className="k-error" role="status">These add up to {total}%. Adjust them to total 100%.</p>}
      </section>
      <section className="k-block sn-stack">{suggest}</section>
      <footer className="k-dock"><button className="pq-button is-primary" type="button" disabled={busy || total !== 100 || [draft.protein, draft.carbs, draft.fat].some(n => !Number.isInteger(n) || n < 1 || n > 80)} onClick={() => void save()}>{busy ? 'Saving…' : 'Save plan'}</button></footer>
    </>}
    {tab === 'Meals' && <section className="k-block" aria-labelledby="diet-schedule-title">
      <div className="k-head"><h2 id="diet-schedule-title">Suggested meals</h2></div>
      <div className="k-group">{meals.map(meal => <article className="k-row sn-meal-time" key={meal.name}>
        <IconTile name={`meal-${meal.key.toLowerCase()}`} tone="amber"/><div className="k-grow"><h3>{meal.name}</h3><small>{meal.time}</small><small>{Math.round(targets.protein * meal.share)} g protein · {Math.round(targets.carbs * meal.share)} g carbs · {Math.round(targets.fats * meal.share)} g fat</small>
        {loggedMeals.some(item => item.meal === meal.key) && <small>{nutrientLabel(nutrientTotal(loggedMeals.filter(item => item.meal === meal.key), item => item.calories), 'kcal')} logged today</small>}</div><span className="k-end"><strong>{Math.round(draft.calories * meal.share)} kcal</strong></span>
      </article>)}</div>
      <p className="k-note">Portions split your daily target. Eat at the times that suit you.</p>
    </section>}
  </div>;
}

function MacroTrack({ plan }: { plan: Plan }) {
  return <div className="sn-split" role="img" aria-label={`Protein ${plan.protein}%, carbs ${plan.carbs}%, fat ${plan.fat}%`}><i style={{ flex: plan.protein }}/><i style={{ flex: plan.carbs }}/><i style={{ flex: plan.fat }}/></div>;
}
