'use client';
import { titleCase } from '../../lib/titleCase';

import { useEffect, useMemo, useRef, useState } from 'react';
import { mealNames, type MealName } from './types';
import { api, type FoodCandidate, type FoodDetail } from '../../lib/api';
import { isOurFood, phoneFoodDetail } from '../../lib/foodLibrary';
import { useFoodSearch } from '../../hooks/useFoodSearch';
import FoodSearchMore from './FoodSearchMore';
import ReportFood from './ReportFood';
import { Icon } from '../Home/icons';
import { previewFoods } from './nutritionPresentation';
import { recentFoodNames } from './recentFoods';
import { localDateString } from '../../lib/progressDates';
import PageBar from '../../components/PageBar';

type FoodSelection = FoodCandidate & { detail?: FoodDetail };
type SavedFood = {
  name: string;
  calories: number | null;
  protein: number | null;
  carbs: number | null;
  fat: number | null;
  fiber?: number;
  per: string;
  group: string;
  fdcId: number;
  description: string;
  servingSizeG: number;
};

const RECENT_KEY = 'physiquequest-recent-foods';
const SUGGESTIONS = ['Chicken breast', 'White rice', 'Egg', 'Banana'];
const round = (value: number) => Math.round(value * 10) / 10;

export default function AddFood({
  initialMeal,
  onBack,
  onSave,
  preview = false,
}: {
  initialMeal: MealName;
  onBack: () => void;
  onSave: (food: SavedFood, meal: MealName, amount: number, unit: 'grams' | 'servings') => void | Promise<void>;
  preview?: boolean;
}) {
  const [meal, setMeal] = useState<MealName>(initialMeal);
  const [query, setQuery] = useState('');
  const search = useFoodSearch(query, !preview);
  const previewResults: FoodSelection[] = !preview ? [] : query.trim() ? previewFoods.filter(food => food.description.toLowerCase().includes(query.trim().toLowerCase())) : previewFoods.slice(0, 3);
  const results: FoodSelection[] = preview ? previewResults : search.results, { loading } = search;
  const [selected, setSelected] = useState<FoodSelection | null>(null);
  const [recent, setRecent] = useState<string[]>(SUGGESTIONS);
  const [amount, setAmount] = useState('150');
  const [unit, setUnit] = useState<'grams' | 'servings'>('grams');
  const [customServing, setCustomServing] = useState('');
  const [detailLoading, setDetailLoading] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const detailRequestRef = useRef(0);
  const pageRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (preview) return;
    try {
      const stored = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
      if (Array.isArray(stored)) setRecent(stored.filter((value): value is string => typeof value === 'string').slice(0, 6));
    } catch { /* Use the suggested foods when there is no saved history. */ }
    // The account diary is the source of truth so recents follow the user across devices; the device copy above is the offline fallback.
    let active = true;
    void api.getNutrition().then(data => {
      const names = recentFoodNames(Array.isArray(data?.meals) ? data.meals : [], localDateString(new Date()));
      if (active && names.length) setRecent(names);
    }).catch(() => { /* Offline: keep the device copy. */ });
    return () => { active = false; };
  }, [preview]);

  useEffect(() => {
    detailRequestRef.current += 1;
    setDetailLoading(false); setError('');
    setSelected(null);
  }, [query, preview]);

  const selectFood = async (food: FoodCandidate) => {
    setUnit('grams');
    setCustomServing('');
    const requestId = ++detailRequestRef.current;
    const item: FoodSelection = results.find(result => result.fdc_id === food.fdc_id) ?? { ...food };
    setSelected(item);
    setError('');
    // A picked food is its own short step: start it at the top.
    pageRef.current?.closest('.scan-content')?.scrollTo(0, 0);
    if (item.detail) { setDetailLoading(false); return; }
    setDetailLoading(true);
    try {
      const detail = await api.getFoodDetail(food.fdc_id);
      if (detailRequestRef.current === requestId) setSelected({ ...item, detail });
    } catch (err) {
      if (detailRequestRef.current === requestId) setError(err instanceof Error ? err.message : 'Could not load nutrition for this food.');
    } finally {
      if (detailRequestRef.current === requestId) setDetailLoading(false);
    }
  };

  const servingSizeG = selected?.detail?.serving_size_g || (Number(customServing) > 0 && Number(customServing) <= 100000 ? Number(customServing) : undefined);
  const grams = unit === 'grams' ? Number(amount) : servingSizeG ? Number(amount) * servingSizeG : NaN;
  const scale = grams / 100;
  const macros = selected?.detail?.per_100g;
  const calculated = useMemo(() => macros && Number.isFinite(scale) ? {
    kcal: macros.kcal === null ? null : macros.kcal * scale,
    protein: macros.protein_g === null ? null : macros.protein_g * scale,
    carbs: macros.carbs_g === null ? null : macros.carbs_g * scale,
    fat: macros.fat_g === null ? null : macros.fat_g * scale,
    fiber: macros.fiber_g == null ? null : macros.fiber_g * scale,
  } : null, [macros, scale]);

  const useRecent = (food: string) => {
    setQuery(food);
  };

  const handleSave = async () => {
    if (saving) return;
    if (!selected || !selected.detail || !calculated || !Number.isFinite(grams) || grams <= 0) return;
    const nextRecent = [selected.description, ...recent.filter(name => name !== selected.description)].slice(0, 6);
    setSaving(true); setError('');
    try { await onSave({
      name: selected.description,
      calories: calculated.kcal === null ? null : round(calculated.kcal),
      protein: calculated.protein === null ? null : round(calculated.protein),
      carbs: calculated.carbs === null ? null : round(calculated.carbs),
      fat: calculated.fat === null ? null : round(calculated.fat),
      ...(calculated.fiber === null ? {} : { fiber: round(calculated.fiber) }),
      per: 'per 100 g',
      group: selected.data_type,
      fdcId: selected.fdc_id,
      description: selected.description,
      servingSizeG: servingSizeG ?? 0,
    }, meal, Number(amount), unit);
      if (!preview) {
        setRecent(nextRecent);
        try { localStorage.setItem(RECENT_KEY, JSON.stringify(nextRecent)); } catch { /* The confirmed meal save remains successful. */ }
      }
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not save food. Try again.'); }
    finally { setSaving(false); }
  };

  const validAmount = Number.isFinite(Number(amount)) && Number(amount) > 0 && Number.isFinite(grams) && grams <= 100000;

  if (selected) {
    // One tap for the usual amounts: servings where the weight of one is known, else grams.
    const taps: [string, number][] = servingSizeG ? [['½', .5], ['1', 1], ['1½', 1.5], ['2', 2]].map(([text, count]) => [String(text), unit === 'servings' ? Number(count) : Math.round(servingSizeG * Number(count))]) : unit === 'grams' ? [50, 100, 150, 200].map(value => [`${value} g`, value]) : [];
    const shown = (value: number | null | undefined) => value == null ? 'Unavailable' : `${value.toFixed(1)} g`;
    return <div className="k-page sn-has-dock k-enter" ref={pageRef} key="picked">
      <PageBar title="Add food" backLabel="Back" onBack={() => { detailRequestRef.current += 1; setSelected(null); setDetailLoading(false); setError(''); }}/>
      <div className="sn-stack">
        <div><h3 className="sn-state">{titleCase(selected.description)}</h3><p className="sn-small">{selected.source || 'USDA'} · {selected.data_type}</p></div>
        {detailLoading && <p className="k-note" role="status">Loading nutrition…</p>}
        {!detailLoading && !selected.detail && error && <p className="k-error" role="alert">{error}</p>}
        <section className="sn-picked" aria-label="Nutrition for this amount">
          <p className="sn-total">{calculated?.kcal != null ? `${Math.round(calculated.kcal)} kcal` : 'Calories unavailable'}</p>
          <div className="sn-grams">{([['Protein', calculated?.protein, 'protein'], ['Carbs', calculated?.carbs, 'carbs'], ['Fat', calculated?.fat, 'fat']] as const).map(([name, value, macro]) => <div key={macro} data-macro={macro}><small>{name}</small><strong>{shown(value)}</strong></div>)}</div>
        </section>
        <section className="sn-choice"><h3>{servingSizeG ? `Servings of ${round(servingSizeG)} g` : 'Amount'}</h3>
          {taps.length > 0 && <div className="k-chips" role="group" aria-label="Quick amounts">{taps.map(([text, value]) => <button type="button" key={text} className="k-chip" aria-pressed={amount === String(value)} onClick={() => setAmount(String(value))}>{text}</button>)}</div>}
          <label className="k-field"><span className="k-label">{unit === 'grams' ? 'Grams' : 'Number of servings'}</span><input className="k-input" type="number" min="0.1" step="any" inputMode="decimal" value={amount} onChange={event => setAmount(event.target.value)} aria-label="Quantity" aria-invalid={!validAmount ? true : undefined} aria-describedby={!validAmount ? 'add-food-amount-error' : undefined} /></label>
          <div className="k-seg sn-unit" role="group" aria-label="Portion unit">
            {(['grams', 'servings'] as const).map(value => <button type="button" key={value} className="sn-cap" aria-pressed={unit === value} onClick={() => { if (value === unit) return; if (Number.isFinite(grams) && servingSizeG) setAmount(String(Number((value === 'grams' ? grams : grams / servingSizeG).toFixed(6)))); else if (value === 'servings') setAmount('1'); else setAmount(''); setUnit(value); }}>{value}</button>)}
          </div>
          {unit === 'servings' && !selected.detail?.serving_size_g && <label className="k-field"><span className="k-label">Grams per serving</span><input className="k-input" type="number" min="0.000001" max="100000" step="any" inputMode="decimal" value={customServing} onChange={event => setCustomServing(event.target.value)} aria-invalid={!validAmount ? true : undefined} aria-describedby={!validAmount ? 'add-food-amount-error' : undefined} placeholder="Enter serving weight" /></label>}
        </section>
        <section className="sn-choice"><h3>Meal</h3><div className="k-chips" role="group" aria-label="Choose a meal">
          {mealNames.map(item => <button type="button" key={item} className="k-chip" aria-pressed={meal === item} onClick={() => setMeal(item)}>{item}</button>)}
        </div></section>
        {selected.detail && isOurFood(selected.fdc_id) && <div><ReportFood key={selected.fdc_id} fdcId={selected.fdc_id}/></div>}
      </div>
      <footer className="k-dock sn-dock-col">
        {!validAmount && <p id="add-food-amount-error" className="k-error" role="alert">Enter a valid quantity and serving weight (up to 100,000 g).</p>}
        {error && selected.detail && <p className="k-error" role="alert">{error}</p>}
        {calculated && Object.values(calculated).some(value => value === null) && <p className="sn-small sn-warn-text">Nutrition information is missing. Known values will be saved.</p>}
        <button type="button" className="pq-button is-primary" disabled={saving || !selected.detail || detailLoading || !calculated || !validAmount} onClick={()=>void handleSave()}>{saving ? 'Saving…' : error && selected.detail ? 'Try again' : `Save to ${meal.toLowerCase()}`}</button>
      </footer>
    </div>;
  }

  return (
    <div className="k-page k-enter" ref={pageRef} key="search">
      <PageBar title="Add food" onBack={onBack}/>

        <label className="sn-searchbox">
          <Icon name="search" size={18} />
          <input className="k-input" aria-label="Search food" placeholder="Search food" value={query} onChange={event => setQuery(event.target.value)} />
          {query && <button type="button" className="k-icon" onClick={() => setQuery('')} aria-label="Clear search"><Icon name="close" size={16} /></button>}
        </label>

        {!query && <section className="k-block" aria-label="Recent and frequent foods">
          <div className="k-head"><h3>Recent</h3></div>
          <div className="k-group">{(recent.length ? recent : SUGGESTIONS).map(food => <button key={food} type="button" className="k-row" onClick={() => useRecent(food)}><Icon name="catch-up" size={20}/><span className="k-grow">{food}</span></button>)}</div>
        </section>}

        {(query || results.length > 0) && <section className="k-block" aria-label="Search results">
          <div className="k-head"><h3>Results</h3></div>
          {loading && !results.length && <p className="k-note" role="status">Searching foods…</p>}
          {results.length > 0 && <div className="k-group">
            {results.map(food => {
              // Calories only from what the phone already holds: no request per row.
              const detail = food.detail ?? phoneFoodDetail(food.fdc_id);
              const per100 = detail?.per_100g.kcal, serving = detail?.serving_size_g;
              // Our own recipes need no source on every row; web and reviewed ones keep theirs.
              const source = food.source === 'PhysiqueQuest' ? /^(Web|Reviewed)/.test(food.data_type) ? food.data_type : '' : food.source || 'USDA';
              return <button type="button" className="k-row" key={food.fdc_id} onClick={() => void selectFood(food)}>
                <span className="k-grow"><strong>{titleCase(food.description)}</strong>{source && <small>{source}</small>}</span>
                {detail && <span className="k-end">{per100 == null ? 'Calories unavailable' : <><strong>{Math.round(serving ? per100 * serving / 100 : per100)} kcal</strong><small>{serving ? `per ${Math.round(serving)} g serving` : 'per 100 g'}</small></>}</span>}
                <Icon name="chevron-right" size={18}/>
              </button>;
            })}
          </div>}
          {!loading && !results.length && <>
            <p className={search.error ? 'k-notice is-danger' : 'k-note'} role={search.error ? 'alert' : undefined}>{search.error || 'No foods found. Try another search.'}</p>
            {search.error && <button type="button" className="k-text" onClick={search.retry}>Try again</button>}
          </>}
          {!preview && query.trim() && <FoodSearchMore search={search} query={query} onFound={food => void selectFood(food)}/>}
        </section>}
    </div>
  );
}
