'use client';
import { titleCase } from '../../lib/titleCase';

import { useEffect, useState } from 'react';
import { api, type FoodCandidate } from '../../lib/api';
import { mergeFoods, phoneFoods } from '../../lib/foodLibrary';

export default function FoodNameSearch({ value, disabled, onChange, onSelect, hint = '' }: { value: string; disabled: boolean; onChange: (value: string) => void; onSelect: (food: FoodCandidate) => void; hint?: string }) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<FoodCandidate[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!query.trim()) { setResults([]); setLoading(false); setError(''); return; }
    let active = true;
    const own = phoneFoods(query);
    setLoading(!own.length); setResults(own); setError('');
    if (own.length >= 5) return;
    const timer = setTimeout(async () => {
      try { const response = await api.searchFoods(query.trim()); if (active) setResults(mergeFoods(own, response.candidates)); }
      catch (err) { if (active && !own.length) setError(err instanceof Error ? err.message : 'Food search unavailable. Try again.'); }
      finally { if (active) setLoading(false); }
    }, 400);
    return () => { active = false; clearTimeout(timer); };
  }, [query, retry]);
  return <div className="sn-stack">
    <label className="k-field"><span className="k-label">Food name</span><input className="k-input" type="search" required maxLength={120} value={value} disabled={disabled} autoComplete="off" aria-describedby={hint ? 'meal-food-search-hint' : undefined} onChange={event => { onChange(event.target.value); setQuery(event.target.value); }}/></label>
    {hint && <p id="meal-food-search-hint" className="sn-small">{hint}</p>}
    {query.trim() && <section aria-label="Matching foods" aria-busy={loading}>
      {loading ? <p className="k-note" role="status">Searching foods…</p> : error ? <><p className="k-error" role="alert">{error}</p><button type="button" className="k-text" disabled={disabled} onClick={() => setRetry(value => value + 1)}>Try again</button></> : results.length ? <div className="k-group">{results.map(food => <button type="button" className="k-row" key={food.fdc_id} disabled={disabled} onClick={() => { onSelect(food); setQuery(''); setResults([]); }}><span className="k-grow"><strong>{titleCase(food.description)}</strong><small>{food.source || 'USDA'} · {food.data_type}</small></span></button>)}</div> : <p className="k-note" role="status">No matching foods. Try another name or keep your own.</p>}
    </section>}
  </div>;
}
