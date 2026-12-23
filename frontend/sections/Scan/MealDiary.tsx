'use client';
import { useState } from 'react';
import { Icon } from '../Home/icons';
import { titleCase } from '../../lib/titleCase';
import { mealNames, type FoodEntry, type MealName } from './types';
import { nutrientLabel, nutrientTotal } from './nutrientTotal';

const mealIcons: Record<MealName, string> = { Breakfast: 'meal-breakfast', Lunch: 'meal-lunch', Dinner: 'meal-dinner', Snack: 'meal-snack' };

export default function MealDiary({ meals, onAdd, onEdit, initialOpen, readOnly = false }: { readOnly?: boolean; meals: FoodEntry[]; onAdd: (meal: MealName) => void; onEdit: (entries: FoodEntry[]) => void; initialOpen?: MealName }) {
  const [open, setOpen] = useState<MealName[]>(initialOpen ? [initialOpen] : []);
  return <div className="k-group sn-meals">{mealNames.map(meal => {
    const entries = meals.filter(item => item.meal === meal);
    const expanded = open.includes(meal);
    const calories = nutrientTotal(entries, item => item.calories);
    const summary = entries.length ? `${titleCase(entries[0].name)}${entries.length > 1 ? ` and ${entries.length - 1} more` : ''}` : '';
    // Nothing logged: the whole row adds food. There is nothing to open.
    if (!entries.length) return <article data-meal={meal.toLowerCase()} key={meal}>{readOnly
      ? <div className="k-row"><Icon name={mealIcons[meal]} size={26}/><span className="k-grow"><strong>{meal}</strong></span><span className="k-end">Nothing logged</span></div>
      : <button type="button" className="k-row" aria-label={`Add food to ${meal}`} onClick={() => onAdd(meal)}><Icon name={mealIcons[meal]} size={26}/><span className="k-grow"><strong>{meal}</strong></span><span className="sn-add"><Icon name="plus" size={18}/> Add</span></button>}</article>;
    return <article data-meal={meal.toLowerCase()} key={meal}>
      <div className="sn-meal-head"><button type="button" className="k-row" aria-expanded={expanded} aria-controls={`meal-diary-${meal}`} onClick={() => setOpen(current => expanded ? current.filter(value => value !== meal) : [...current, meal])}>
        <Icon name={mealIcons[meal]} size={26}/><span className="k-grow"><strong>{meal}</strong><small>{summary}</small><small>{nutrientLabel(calories, 'kcal')}</small></span><span className={`sn-chevron${expanded ? ' open' : ''}`} aria-hidden="true"><Icon name="chevron-down" size={18}/></span>
      </button>{!readOnly && <button type="button" className="k-text sn-add" onClick={() => onAdd(meal)} aria-label={`Add food to ${meal}`}><Icon name="plus" size={18}/> Add</button>}</div>
      <div id={`meal-diary-${meal}`} hidden={!expanded} className="sn-foods">{entries.length ? entries.map(entry => readOnly ? <div className="k-row" key={entry.id}><span className="k-grow"><strong>{titleCase(entry.name)}</strong><small>{[entry.detail && entry.detail !== entry.name ? entry.detail : '', entry.source, entry.edited ? 'edited' : '', entry.time].filter(Boolean).join(' · ')}</small></span><span className="k-end">{nutrientLabel(entry.calories, 'kcal')}</span></div> : <button type="button" className="k-row" key={entry.id} onClick={() => onEdit([entry])} aria-label={`Edit ${titleCase(entry.name)} in ${meal}`}><span className="k-grow"><strong>{titleCase(entry.name)}</strong><small>{[entry.detail && entry.detail !== entry.name ? entry.detail : '', entry.source, entry.edited ? 'edited' : '', entry.time].filter(Boolean).join(' · ')}</small></span><span className="k-end">{nutrientLabel(entry.calories, 'kcal')} <Icon name="edit" size={15}/></span></button>) : null}</div>
    </article>;
  })}</div>;
}
