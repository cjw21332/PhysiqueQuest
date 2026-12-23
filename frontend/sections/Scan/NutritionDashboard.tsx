'use client';
import { useMemo, useState, type ReactNode } from 'react';
import AdditionalNutrition from '../Scan/AdditionalNutrition';
import { nutrientTotal, knownNutrientTotal } from '../Scan/nutrientTotal';

import { Icon } from '../Home/icons';
import TabHeader from '../../components/TabHeader';
import CalorieProgress from '../Home/CalorieProgress';
import { nutritionTargets, type FoodEntry, type MealName } from './types';
import MealDiary from './MealDiary';
import WaterTracker from './WaterTracker';
import { summarizeHistory } from './nutritionPresentation';
import { carbonForPeriod, CAR_KG_PER_KM, type CarbonPeriod } from '../../lib/foodCarbon';
import { formatLocalDate } from '../../lib/localDate.mjs';

const CARBON_PERIODS: { key: CarbonPeriod; label: string; previous: string }[] = [
  { key: 'day', label: 'Day', previous: 'the day before' },
  { key: 'week', label: 'Week', previous: 'last week' },
  { key: 'month', label: 'Month', previous: 'last month' },
  { key: 'year', label: 'Year', previous: 'last year' },
  { key: 'all', label: 'All time', previous: '' },
];
const kgText = (kg: number) => kg >= 100 ? Math.round(kg).toLocaleString('en-US') : kg.toFixed(1);
const dateText = (day: string, options: Intl.DateTimeFormatOptions) => new Date(`${day}T12:00:00`).toLocaleDateString('en-US', options);
function carbonRangeLabel(period: CarbonPeriod, from: string, to: string, firstLogged: string | null) {
  if (period === 'all') return firstLogged ? `Every log since ${dateText(firstLogged, { month: 'short', day: 'numeric', year: 'numeric' })}` : 'Every food you log in Scan';
  if (period === 'day') return dateText(from, { weekday: 'long', month: 'short', day: 'numeric' });
  if (period === 'week') return `${dateText(from, { month: 'short', day: 'numeric' })} to ${dateText(to, { month: 'short', day: 'numeric' })}`;
  if (period === 'month') return dateText(from, { month: 'long', year: 'numeric' });
  if (period === 'year') return from.slice(0, 4);
  return from === to ? 'All your logged meals' : `Since ${dateText(from, { month: 'short', year: 'numeric' })}`;
}

/** Estimated food CO2e by day (default), week, month, year or all time, with its sources and local swaps. */
function FoodCarbon({ entries, anchor }: { entries: FoodEntry[]; anchor: string }) {
  const [period, setPeriod] = useState<CarbonPeriod>('day');
  const data = useMemo(() => carbonForPeriod(entries, period, anchor), [entries, period, anchor]);
  const option = CARBON_PERIODS.find(item => item.key === period)!;
  const peak = Math.max(0, ...data.buckets.map(bucket => bucket.kg));
  const top = data.buckets.find(bucket => bucket.kg === peak && peak > 0);
  const change = data.previousKg ? Math.round((data.totalKg - data.previousKg) / data.previousKg * 100) : null;
  const dense = data.buckets.length > 12;
  const unit = period === 'day' ? 'meal' : period === 'week' || period === 'month' ? 'day' : data.buckets[0]?.key.length === 4 ? 'year' : 'month';
  const current = period === 'year' || (period === 'all' && unit === 'month') ? anchor.slice(0, 7) : period === 'all' ? anchor.slice(0, 4) : anchor;
  return <section className="k-block sn-carbon" aria-labelledby="carbon-title">
    <div>
      <div className="k-head"><h3 id="carbon-title">Food carbon footprint</h3></div>
      {data.foods > 0 && <p className="k-note">{carbonRangeLabel(period, data.from, data.to, data.firstLogged)}</p>}
    </div>
    <div className="k-seg" role="tablist" aria-label="Footprint period">{CARBON_PERIODS.map(item => <button key={item.key} type="button" role="tab" aria-selected={period === item.key} onClick={() => setPeriod(item.key)}>{item.label}</button>)}</div>
    {data.foods > 0 && <div className="sn-row-split" role="tabpanel" aria-label={`${option.label} footprint`}>
      <p className="k-figure"><strong>{kgText(data.totalKg)}</strong><small>kg CO₂e</small></p>
      {change !== null && change !== 0 && <span className="k-note">{Math.abs(change)}% {change > 0 ? 'higher' : 'lower'} than {option.previous}</span>}
    </div>}
    {data.foods ? <>
      <p className="sn-small">Like driving {Math.round(data.drivingKm).toLocaleString('en-US')} km{data.undated > 0 && <> · {data.undated} waiting to sync, counted but not charted</>}</p>
      <div className={`sn-bars${dense ? ' is-dense' : ''}`} role="img" aria-label={`Footprint per ${unit}${top ? `; highest: ${top.label}, ${kgText(top.kg)} kg` : ''}`}>
        {data.buckets.map((bucket, index) => <div key={bucket.key} className={`sn-bar-col${bucket.key === current ? ' is-current' : ''}`}>
          <span><i style={{ height: `${peak ? Math.max(bucket.kg ? 6 : 0, bucket.kg / peak * 100) : 0}%` }}/></span>
          <small aria-hidden="true">{!dense || index % 7 === 0 ? bucket.label : ''}</small>
        </div>)}
      </div>
      <ul className="sn-sources" aria-label="Biggest sources">{data.bySource.slice(0, 5).map(row => <li key={row.group}>
        <span>{row.group}</span>
        <span className="k-track" aria-hidden="true"><span style={{ width: `${Math.max(3, row.share * 100)}%` }}/></span>
        <b>{kgText(row.kg)} kg</b>
      </li>)}</ul>
      {data.swaps.slice(0, 1).map(swap => <p className="k-notice" key={swap}>{swap}</p>)}
      <details className="sn-method"><summary>How this is estimated</summary><p>Estimates from food type and portion (Poore &amp; Nemecek 2018); foods without a weight count as 150 g. The driving comparison uses {CAR_KG_PER_KM} kg CO₂e per km for an average petrol car.</p></details>
    </> : <p className="k-note">{period === 'day' ? 'No meals logged on this day.' : 'No meals logged in this period.'}</p>}
  </section>;
}

export default function NutritionDashboard({
  targets = nutritionTargets, onPlan, onSupplements,
  meals,
  historyMeals = meals,
  water,
  onScan,
  onLabel,
  onUpload,
  onSearch,
  onAdd,
  onHistory,
  onEdit,
  onWater,
  highlightedMeal, readOnly = false, dayPicker, mealsHeading = "Today's meals", day = formatLocalDate(),
  alerts,
  failed = false,
}: {
  targets?: typeof nutritionTargets;
  onPlan: () => void;
  onSupplements: () => void;
  meals: FoodEntry[];
  historyMeals?: FoodEntry[];
  water: number;
  onScan: () => void;
  onLabel?: () => void;
  onUpload?: () => void;
  onSearch?: () => void;
  onAdd: (meal: MealName) => void;
  onHistory: () => void;
  onEdit: (entries: FoodEntry[]) => void;
  onWater: (value: number) => Promise<void>;
  readOnly?: boolean;
  highlightedMeal?: MealName;
  dayPicker?: ReactNode;
  alerts?: ReactNode;
  /** The log could not be read: say so instead of showing zeros. */
  failed?: boolean;
  mealsHeading?: string;
  /** Day chosen in the day picker (YYYY-MM-DD); the carbon card's periods are around it. */
  day?: string;
}) {
  const calorieTarget = targets.calories;
  const macroTargets = { Protein: targets.protein, Carbs: targets.carbs, Fats: targets.fats };
  const calories = nutrientTotal(meals, item => item.calories);
  const protein = nutrientTotal(meals, item => item.protein);
  const carbs = nutrientTotal(meals, item => item.carbs);
  const fats = nutrientTotal(meals, item => item.fat);
  const knownCalories = knownNutrientTotal(meals, item => item.calories);
  const knownProtein = knownNutrientTotal(meals, item => item.protein);
  const knownCarbs = knownNutrientTotal(meals, item => item.carbs);
  const knownFats = knownNutrientTotal(meals, item => item.fat);
  const missingFoods = meals.filter(item => [item.calories, item.protein, item.carbs, item.fat].some(value => typeof value !== 'number' || !Number.isFinite(value) || value < 0));
  const historyAverage = summarizeHistory(historyMeals, 7).average;
  const shownCalories = calories ?? knownCalories.total;

  return (
    <div className="k-page k-enter">
      <TabHeader as="h1" title="Nutrition"/>
      {alerts && <div className="sn-notices">{alerts}</div>}
      {dayPicker}

      {!failed && <section className="sn-summary" aria-label="Today's nutrition">
        {shownCalories === null ? <p className="k-figure">Calories incomplete</p> : <p className="k-figure">{Math.round(shownCalories).toLocaleString()}<small>{calories === null ? 'known kcal' : `/ ${calorieTarget.toLocaleString()} kcal`}</small></p>}
        {calories !== 0 && <p className="sn-remaining">{calories === null ? 'Daily total incomplete' : <><strong>{Math.abs(Math.round(calories - calorieTarget)).toLocaleString()}</strong> kcal {calories > calorieTarget ? 'over target' : 'remaining'}</>}</p>}
        <CalorieProgress calories={calories ?? knownCalories.total} target={calorieTarget} detailed partial={calories === null && knownCalories.total !== null} line/>
        <div className="sn-macros">
          <MacroBar label="Protein" current={protein} known={knownProtein.total} target={macroTargets.Protein}/><MacroBar label="Carbs" current={carbs} known={knownCarbs.total} target={macroTargets.Carbs}/><MacroBar label="Fats" current={fats} known={knownFats.total} target={macroTargets.Fats}/>
        </div>
      </section>}
      {missingFoods.length > 0 && <p className="k-notice k-block" role="status">Some nutrition is missing for {missingFoods.map(item => item.name).join(', ')}. Totals show known values only.</p>}

      <div className="sn-log">
        {readOnly ? <div className="k-notice sn-locked" aria-disabled="true"><Icon name="lock" size={20}/><strong>Meal scanning is paused</strong></div> : <div className="k-tiles">
          <button type="button" className="k-tile is-primary sn-photo-tile" onClick={onScan}>
            <Icon name="camera" size={24}/>
            <span>Add food<small className="visually-hidden">Snap your plate, scan a label or search</small></span>
          </button>
          {onLabel && <button type="button" className="k-tile" onClick={onLabel}><Icon name="nutrition-label" size={22}/>Scan label</button>}
          {onSearch && <button type="button" className="k-tile" onClick={onSearch}><Icon name="search" size={22}/>Search food</button>}
          {onUpload && <button type="button" className="k-tile" onClick={onUpload}><Icon name="image" size={22}/>Upload photo</button>}
        </div>}
      </div>

      {!failed && <><section className="k-block" aria-labelledby="scan-today-heading">
        <div className="k-head"><h2 id="scan-today-heading">{mealsHeading}</h2></div>
        <MealDiary readOnly={readOnly} meals={meals} onAdd={onAdd} onEdit={onEdit} initialOpen={highlightedMeal}/>
      </section>

      <WaterTracker readOnly={readOnly} water={water} onWater={onWater}/></>}

      <section className="k-block" aria-labelledby="scan-more-heading">
        <div className="k-head"><h2 id="scan-more-heading">More</h2></div>
        <div className="k-group">
          <button type="button" className="k-row" onClick={onPlan}><span className="k-grow"><strong>My dietary plan</strong></span><Icon name="chevron-right" size={18} /></button>
          <button type="button" className="k-row" onClick={onSupplements}><span className="k-grow"><strong>Supplement guide</strong></span><Icon name="chevron-right" size={18} /></button>
          <button type="button" className="k-row" onClick={onHistory}>
            <span className="k-grow"><strong>Food history</strong>{historyAverage ? <small>{`7-day average ${historyAverage.toLocaleString()} kcal`}</small> : null}</span>
            <Icon name="chevron-right" size={18} />
          </button>
        </div>
      </section>

      {/* Secondary detail sits below logging so the main actions are on the first screen. */}
      {!failed && <><div className="k-block sn-nutrients"><AdditionalNutrition entries={meals}/></div>
      <FoodCarbon entries={historyMeals} anchor={day}/></>}
    </div>
  );
}

function MacroBar({ label, current, known, target }: { label: string; current: number | null; known: number | null; target: number }) {
  const shown = current ?? known;
  const progress = shown === null || target <= 0 ? 0 : Math.min(100, Math.max(0, (shown / target) * 100));
  return (
    <div className="sn-macro" data-macro={label.toLowerCase()}>
      <span>{label}</span><b>{current === null ? shown === null ? 'Unavailable' : `${Math.round(shown)} g` : `${Math.round(current)} / ${target} g`}</b>
      <div className="k-track" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={target} {...(current === null ? { 'aria-valuetext': shown === null ? 'Unavailable' : `${Math.round(shown)} grams known; total incomplete` } : { 'aria-valuenow': Math.min(target, Math.round(current)) })}>
        <span style={{ width: `${progress}%` }} />
      </div>
    </div>
  );
}
