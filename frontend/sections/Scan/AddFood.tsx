'use client';
import { titleCase } from '../../lib/titleCase';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { mealNames, type MealName } from './types';
import { api, type FoodCandidate, type FoodDetail } from '../../lib/api';
import { mergeFoods, phoneFoods } from '../../lib/foodLibrary';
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
  const [results, setResults] = useState<FoodSelection[]>(preview ? previewFoods.slice(0, 3) : []);
  const [selected, setSelected] = useState<FoodSelection | null>(preview ? previewFoods[0] : null);
  const [recent, setRecent] = useState<string[]>(SUGGESTIONS);
  const [amount, setAmount] = useState('150');
  const [unit, setUnit] = useState<'grams' | 'servings'>('grams');
  const [customServing, setCustomServing] = useState('');
  const [loading, setLoading] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestQueryRef = useRef('');
  const detailRequestRef = useRef(0);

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

  const fetchResults = useCallback(async (search: string) => {
    const trimmed = search.trim();
    latestQueryRef.current = trimmed;
    if (!trimmed) { setResults([]); setLoading(false); setError(''); return; }
    const own = phoneFoods(trimmed);
    if (own.length >= 5) { setLoading(false); return; }
    setLoading(!own.length);
    setError('');
    try {
      const response = await api.searchFoods(trimmed);
      if (latestQueryRef.current === trimmed) setResults(mergeFoods(own, response.candidates));
    } catch (err) {
      if (latestQueryRef.current === trimmed && !own.length) {
        setResults([]);
        setError(err instanceof Error ? err.message : 'Food search is unavailable. Try again.');
      }
    } finally {
      if (latestQueryRef.current === trimmed) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (preview) {
      const found = query.trim() ? previewFoods.filter(food => food.description.toLowerCase().includes(query.trim().toLowerCase())) : previewFoods.slice(0, 3);
      setResults(found); setSelected(found[0] ?? null); setLoading(false); setError(''); return;
    }
    if (debounceRef.current) clearTimeout(debounceRef.current);
    latestQueryRef.current = query.trim();
    detailRequestRef.current += 1;
    setDetailLoading(false);
    setSelected(null);
    if (query.trim()) {
      const own = phoneFoods(query);
      setResults(own);
      setError('');
      setLoading(!own.length);
      debounceRef.current = setTimeout(() => void fetchResults(query), 500);
    } else { setResults([]); setLoading(false); setError(''); }
    return () => { if (debounceRef.current) clearTimeout(debounceRef.current); };
  }, [query, fetchResults, preview]);

  const selectFood = async (food: FoodCandidate) => {
    setUnit('grams');
    setCustomServing('');
    const requestId = ++detailRequestRef.current;
    const item: FoodSelection = results.find(result => result.fdc_id === food.fdc_id) ?? { ...food };
    setSelected(item);
    setError('');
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
  return (
    <div className="k-page sn-has-dock k-enter">
      <PageBar title="Add food" onBack={onBack}/>

        <label className="sn-searchbox">
          <Icon name="search" size={18} />
          <input className="k-input" aria-label="Search food" placeholder="Search food" value={query} onChange={event => setQuery(event.target.value)} />
          {query && <button type="button" className="k-icon" onClick={() => setQuery('')} aria-label="Clear search"><Icon name="close" size={16} /></button>}
        </label>

        <div className="k-chips is-scroll k-block" style={{ marginTop: 12 }} aria-label="Choose a meal">
          {mealNames.map(item => <button type="button" key={item} className="k-chip" aria-pressed={meal === item} onClick={() => setMeal(item)}>{item}</button>)}
        </div>

        <section className="k-block" aria-label="Recent and frequent foods">
          <div className="k-head"><h3>Recent &amp; frequent</h3></div>
          <div className="k-chips is-scroll">{(recent.length ? recent : SUGGESTIONS).map(food => <button key={food} type="button" className="k-chip" onClick={() => useRecent(food)}>{food}</button>)}</div>
        </section>

        {(query || loading || error || results.length > 0) && <section className="k-block" aria-label="Search results">
          <div className="k-head"><h3>Results</h3></div>
          {loading && <p className="k-note" role="status">Searching foods…</p>}
          {results.length > 0 && <div className="k-group">
            {results.map(food => {
              const isSelected = selected?.fdc_id === food.fdc_id;
              const detail = isSelected ? selected?.detail : food.detail;
              return <button type="button" className="k-row" key={food.fdc_id} aria-pressed={isSelected} onClick={() => void selectFood(food)}>
                <i className="sn-pick" aria-hidden="true" />
                <span className="k-grow"><strong>{titleCase(food.description)}</strong><small>{food.source || 'USDA'} · {food.data_type} · per 100 g</small></span>
                <span className="k-end">{detail ? detail.per_100g.kcal === null ? 'Calories unavailable' : `${Math.round(detail.per_100g.kcal)} kcal` : 'Select to load'}</span>
              </button>;
            })}
          </div>}
          {!loading && !results.length && <>
            <p className={error ? 'k-notice is-danger' : 'k-note'} role={error ? 'alert' : undefined}>{error || 'No foods found. Try another search.'}</p>
            {error && <button type="button" className="k-text" onClick={() => void fetchResults(query)}>Try again</button>}
          </>}
        </section>}

        {/* Amounts mean nothing until there is a food to measure. */}
        {selected && <><section className="k-block sn-stack">
          <div className="k-head"><h3>Portion</h3></div>
          <div className="sn-grid">
            <label className="k-field"><span className="k-label">Quantity</span><input className="k-input" type="number" min="0.1" step="any" inputMode="decimal" value={amount} onChange={event => setAmount(event.target.value)} aria-label="Quantity" aria-invalid={selected && !validAmount ? true : undefined} aria-describedby={selected && !validAmount ? 'add-food-amount-error' : undefined} /></label>
            <div className="k-seg" aria-label="Portion unit">
              {(['grams', 'servings'] as const).map(value => <button type="button" key={value} className="sn-cap" aria-pressed={unit === value} onClick={() => { if (value === unit) return; if (Number.isFinite(grams) && servingSizeG) setAmount(String(Number((value === 'grams' ? grams : grams / servingSizeG).toFixed(6)))); else if (value === 'servings') setAmount('1'); else setAmount(''); setUnit(value); }}>{value}</button>)}
            </div>
          </div>
          {unit === 'servings' && !selected?.detail?.serving_size_g && <label className="k-field"><span className="k-label">Grams per serving</span><input className="k-input" type="number" min="0.000001" max="100000" step="any" inputMode="decimal" value={customServing} onChange={event => setCustomServing(event.target.value)} aria-invalid={selected && !validAmount ? true : undefined} aria-describedby={selected && !validAmount ? 'add-food-amount-error' : undefined} placeholder="Enter serving weight" /></label>}
          {unit === 'servings' && servingSizeG && <p className="sn-small">One serving = {round(servingSizeG)} g</p>}
        </section>

        <section className="k-block">
          <div className="k-head"><h3>Nutrition</h3><span>{unit === 'grams' ? `${Number(amount) || 0} g` : `${round(grams) || 0} g`}</span></div>
          {detailLoading && <p className="k-note" role="status">Loading nutrition…</p>}
          {!detailLoading && selected && !selected.detail && error && <p className="k-error" role="alert">{error}</p>}
          <div className="k-group sn-values">{[
            ['Calories', calculated?.kcal != null ? `${Math.round(calculated.kcal)} kcal` : 'Unavailable', ''],
            ['Protein', calculated?.protein != null ? `${calculated.protein.toFixed(1)} g` : 'Unavailable', 'protein'],
            ['Carbohydrates', calculated?.carbs != null ? `${calculated.carbs.toFixed(1)} g` : 'Unavailable', 'carbs'],
            ['Fat', calculated?.fat != null ? `${calculated.fat.toFixed(1)} g` : 'Unavailable', 'fat'],
          ].map(([label, value, macro]) => <div key={label} data-macro={macro || undefined}><span>{label}</span><b className={value === 'Unavailable' ? 'is-missing' : undefined}>{value}</b></div>)}</div>
        </section></>}

      <footer className="k-dock sn-dock-col">
        {selected && !validAmount && <p id="add-food-amount-error" className="k-error" role="alert">Enter a valid quantity and serving weight (up to 100,000 g).</p>}
        {error && selected?.detail && <p className="k-error" role="alert">{error}</p>}
        {calculated && Object.values(calculated).some(value => value === null) && <p className="sn-small sn-warn-text">Nutrition information is missing. Known values will be saved.</p>}
        <button type="button" className="pq-button is-primary" disabled={saving || !selected?.detail || detailLoading || !calculated || !validAmount} onClick={()=>void handleSave()}>{saving ? 'Saving…' : `Save to ${meal}`}</button>
      </footer>
    </div>
  );
}
