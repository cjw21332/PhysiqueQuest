'use client';
import { titleCase } from '../../lib/titleCase';

import { useState } from 'react';
import type { FoodCandidate } from '../../lib/api';
import { useFoodSearch } from '../../hooks/useFoodSearch';
import FoodSearchMore from './FoodSearchMore';

export default function FoodNameSearch({ value, disabled, onChange, onSelect, hint = '' }: { value: string; disabled: boolean; onChange: (value: string) => void; onSelect: (food: FoodCandidate) => void; hint?: string }) {
  const [query, setQuery] = useState('');
  const search = useFoodSearch(query), { results, loading, error } = search;
  const pick = (food: FoodCandidate) => { onSelect(food); setQuery(''); };
  return <div className="sn-stack">
    <label className="k-field"><span className="k-label">Food name</span><input className="k-input" type="search" required maxLength={120} value={value} disabled={disabled} autoComplete="off" aria-describedby={hint ? 'meal-food-search-hint' : undefined} onChange={event => { onChange(event.target.value); setQuery(event.target.value); }}/></label>
    {hint && <p id="meal-food-search-hint" className="sn-small">{hint}</p>}
    {query.trim() && <section aria-label="Matching foods" aria-busy={loading}>
      {loading && !results.length ? <p className="k-note" role="status">Searching foods…</p> : error ? <><p className="k-error" role="alert">{error}</p><button type="button" className="k-text" disabled={disabled} onClick={search.retry}>Try again</button></> : results.length ? <div className="k-group">{results.map(food => <button type="button" className="k-row" key={food.fdc_id} disabled={disabled} onClick={() => pick(food)}><span className="k-grow"><strong>{titleCase(food.description)}</strong>{(food.source !== 'PhysiqueQuest' || /^(Web|Reviewed)/.test(food.data_type)) && <small>{food.source === 'PhysiqueQuest' ? food.data_type : food.source || 'USDA'}</small>}</span></button>)}</div> : <p className="k-note" role="status">No matching foods. Try another name or keep your own.</p>}
      <FoodSearchMore search={search} query={query} disabled={disabled} onFound={pick}/>
    </section>}
  </div>;
}
