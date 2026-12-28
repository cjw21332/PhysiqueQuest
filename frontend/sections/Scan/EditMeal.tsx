'use client';
import { titleCase } from '../../lib/titleCase';

import { useState } from 'react';
import { Icon } from '../Home/icons';
import { mealNames, type FoodEntry } from './types';
import FoodNameSearch from './FoodNameSearch';
import DeleteConfirmation from '../../components/DeleteConfirmation';
import PageBar from '../../components/PageBar';

const nutrients = ['calories', 'protein', 'carbs', 'fat', 'saturatedFat', 'transFat', 'fiber', 'sugars', 'addedSugar', 'sodium', 'cholesterol'] as const;
const weightOf = (item: FoodEntry) => item.estWeightG || (item.servingUnit === 'g' ? item.servingQuantity : undefined);

export default function EditMeal({ entries, onBack, onSave, onDelete }: { entries: FoodEntry[]; onBack: () => void; onSave: (entry: FoodEntry) => Promise<void>; onDelete: (entry: FoodEntry) => Promise<void> }) {
  const [entry, setEntry] = useState(entries[0]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [quantity, setQuantity] = useState(String(weightOf(entries[0]) ?? ''));
  const [baseline, setBaseline] = useState(entries[0]);
  const [unit, setUnit] = useState<'grams' | 'servings'>('grams');
  const [serving, setServing] = useState(String(entries[0].servingSizeG ?? ''));
  const servingSize = Number(serving);
  const validServing = Number.isFinite(servingSize) && servingSize > 0 && servingSize <= 100000;
  const changeQuantity = (value: string, nextUnit = unit, basis = servingSize) => {
    setQuantity(value);
    const next = Number(value) * (nextUnit === 'servings' ? basis : 1), original = weightOf(baseline);
    if (!value) { if (!original) setEntry(current => ({ ...current, estWeightG: undefined })); return; }
    if (!Number.isFinite(next) || next <= 0 || next > 100000) return;
    setEntry(current => {
      const updated = { ...current, estWeightG: next, ...(nextUnit === 'servings' && basis > 0 ? { servingSizeG: basis } : {}), detail: `${current.name} · ${Number(next.toFixed(4))} g` };
      if (original) for (const key of nutrients) {
        const amount = baseline[key];
        if (typeof amount === 'number') updated[key] = Number((amount * next / original).toFixed(2));
      }
      return updated;
    });
  };
  const grams = Number(quantity) * (unit === 'servings' ? servingSize : 1);
  const quantityValid = quantity === '' && unit === 'grams' ? !weightOf(baseline) : (unit === 'grams' || validServing) && Number.isFinite(grams) && grams > 0 && grams <= 100000;
  const quantityHint = unit === 'servings' && !validServing ? 'Enter the weight of one serving to calculate the portion.' : weightOf(baseline) ? '' : 'No weight saved. Enter one and check the values.';
  const save = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving || !quantityValid) return;
    setSaving(true); setError('');
    try { await onSave({ ...entry, name: entry.name.trim() }); }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not save changes. Please try again.'); }
    finally { setSaving(false); }
  };
  return <form className="k-page sn-has-dock k-enter" onSubmit={save}>
    <PageBar title="Edit meal" onBack={onBack} backLabel="Back to Nutrition" disabled={saving}/>
    <div className="sn-stack"><div><p className="k-figure">{entry.calories == null ? 'No value' : Math.round(entry.calories).toLocaleString()}{entry.calories != null && <small>kcal</small>}</p><p className="k-lead">{[entry.source, entry.date && new Date(`${entry.date}T12:00:00`).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' }), entry.time].filter(Boolean).join(' · ')}</p></div>
    <h3 className="visually-hidden">Meal details</h3>
    {entries.length > 1 && <label className="k-field"><span className="k-label">Food to edit</span><select className="k-input" disabled={saving} value={entry.id} onChange={event => { const next = entries.find(item => item.id === event.target.value)!; setEntry(next); setBaseline(next); setQuantity(String(weightOf(next) ?? '')); setUnit('grams'); setServing(String(next.servingSizeG ?? '')); setError(''); }}>{entries.map(item => <option key={item.id} value={item.id}>{titleCase(item.name)}</option>)}</select></label>}
    <FoodNameSearch key={entry.id} value={entry.name} disabled={saving} onChange={name => setEntry({ ...entry, name, fdcId: undefined })} onSelect={food => setEntry({ ...entry, name: food.description.slice(0, 120), fdcId: food.fdc_id })}/>
    <fieldset disabled={saving} className="sn-choice"><legend>Meal</legend><div className="k-chips">{mealNames.map(meal => <button type="button" key={meal} className="k-chip" aria-pressed={entry.meal === meal} onClick={() => setEntry({ ...entry, meal })}>{meal}</button>)}</div></fieldset>
    <div className="sn-row-split"><label className="k-label" htmlFor="meal-quantity">Quantity</label><div className="k-seg sn-unit" role="group" aria-label="Quantity unit">{(['grams', 'servings'] as const).map(value => <button type="button" key={value} disabled={saving} aria-pressed={unit === value} onClick={() => { if (unit === value) return; const currentGrams = weightOf(entry); setUnit(value); setQuantity(currentGrams && (value === 'grams' || validServing) ? String(Number((value === 'grams' ? currentGrams : currentGrams / servingSize).toFixed(6))) : ''); }}>{value === 'grams' ? 'Grams' : 'Servings'}</button>)}</div></div>
    <label className="sn-suffix"><input className="k-input" id="meal-quantity" type="number" min="0.000001" step="any" inputMode="decimal" placeholder="Weight" disabled={saving} value={quantity} aria-describedby={quantityHint ? 'meal-quantity-hint' : undefined} aria-invalid={!quantityValid} onChange={event => changeQuantity(event.target.value)}/><span>{unit === 'grams' ? 'g' : 'servings'}</span></label>
    {unit === 'servings' && <label className="k-field"><span className="k-label">Grams per serving</span><input className="k-input" type="number" min="0.000001" max="100000" step="any" inputMode="decimal" placeholder="Enter serving weight" disabled={saving} value={serving} onChange={event => { const value = event.target.value, size = Number(value); setServing(value); if (Number.isFinite(size) && size > 0 && size <= 100000) { const currentWeight = weightOf(entry); if (currentWeight) { setQuantity(String(Number((currentWeight / size).toFixed(6)))); setEntry(current => ({ ...current, servingSizeG: size })); } else if (quantity) changeQuantity(quantity, 'servings', size); } }}/></label>}
    {quantityHint && <p id="meal-quantity-hint" className="sn-small">{quantityHint}</p>}
    {!quantityValid && <p className="k-error" role="alert">Enter a valid quantity and serving weight, up to 100,000 g.</p>}</div>
    <div className="k-block"><div className="k-head"><h3>Nutrition values</h3></div>
    <div className="sn-grid">{([{ key: 'calories', label: 'Calories', unit: 'kcal' }, { key: 'protein', label: 'Protein', unit: 'g' }, { key: 'carbs', label: 'Carbohydrates', unit: 'g' }, { key: 'fat', label: 'Fat', unit: 'g' }] as const).map(({ key, label, unit }) => <label className="k-field" key={key}>{label} ({unit})<input className="k-input" type="number" placeholder="Unavailable" min="0" step="any" inputMode="decimal" disabled={saving} value={entry[key] ?? ''} onChange={event => { const updated = { ...entry, [key]: event.target.value === '' ? null : Number(event.target.value) }; setEntry(updated); setBaseline(updated); }}/></label>)}</div></div>
    {error && <p className="k-error k-block" role="alert">{error}</p>}
    <div className="k-block"><button type="button" className="k-text is-danger" disabled={saving} onClick={() => setDeleting(true)}><Icon name="trash" size={17}/> Delete entry</button></div>
    {deleting && <DeleteConfirmation title="Delete this entry?" description={`${entry.meal} · ${entry.name}${entry.calories == null ? '' : ` (${entry.calories} kcal)`} will be removed and today's totals recalculated.`} confirmLabel="Delete entry" busy={saving} onCancel={() => setDeleting(false)} onConfirm={() => { setSaving(true); void onDelete(entry).catch(err => { setError(err instanceof Error ? err.message : 'Could not delete entry.'); setDeleting(false); }).finally(() => setSaving(false)); }}/>}
    <footer className="k-dock"><button type="submit" className="pq-button is-primary" disabled={saving || !quantityValid || !entry.name.trim() || [entry.calories, entry.protein, entry.carbs, entry.fat].some(value => value !== null && (!Number.isFinite(value) || value < 0))}>{saving ? 'Saving…' : 'Save changes'}</button></footer>
  </form>;
}
