'use client';
import { useState, type FormEvent } from 'react';
import { api, type AdminLearnedFood } from '../../../lib/api';
import { Card, Confirm, Drawer, SearchBox, State, errorText, useAdminData } from '../ui';

const STATUS = { estimate: 'Web estimate', checked: 'Two sites agree', approved: 'Reviewed', library: 'Our recipe' };
const FIELDS = [['kcal', 'Calories (kcal)', 950], ['protein', 'Protein (g)', 100], ['carbs', 'Carbs (g)', 100], ['fat', 'Fat (g)', 100], ['fiber', 'Fiber (g), empty if unknown', 100]] as const;
const numbers = (food: AdminLearnedFood) => `${food.kcal} kcal · ${food.protein} g protein · ${food.carbs} g carbs · ${food.fat} g fat · ${food.fiber === null ? 'fiber unknown' : `${food.fiber} g fiber`}`;

/** Foods the app learned from the web: reported ones first. Numbers change only here. */
export default function LearnedFoods() {
  const { data, error, loading, reload } = useAdminData(() => api.getAdminLearnedFoods(), []);
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState<AdminLearnedFood | null>(null);
  const [removing, setRemoving] = useState(false);
  const [into, setInto] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const items = data?.items ?? [], wanted = search.trim().toLowerCase(), shown = items.filter(food => food.name.toLowerCase().includes(wanted));
  const show = (food: AdminLearnedFood | null) => { setOpen(food); setInto(''); setProblem(''); setRemoving(false); };
  const decide = async (decision: Parameters<typeof api.decideAdminLearnedFood>[1]) => {
    if (!open || busy) return;
    setBusy(true); setProblem('');
    try { await api.decideAdminLearnedFood(open.id, decision); show(null); reload(); }
    catch (e) { setProblem(errorText(e, 'Could not save. Try again.')); setRemoving(false); }
    finally { setBusy(false); }
  };
  const correct = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget), read = (key: string) => String(form.get(key) ?? '').trim();
    void decide({ action: 'correct', values: { kcal: Number(read('kcal')), protein: Number(read('protein')), carbs: Number(read('carbs')), fat: Number(read('fat')), fiber: read('fiber') === '' ? null : Number(read('fiber')) } });
  };
  return <Card title="Learned foods" action={<SearchBox value={search} onChange={setSearch} label="Search learned foods" placeholder="Search foods" />}>
    <State loading={loading && !data} error={error} empty={!shown.length && (wanted ? 'No learned food has this name.' : 'Nothing learned yet. Foods appear here after a web search in the app.')} onRetry={reload}>
      <ul className="adm-learned">{shown.map(food => <li key={food.id}><button type="button" onClick={() => show(food)}>
        <strong>{food.name}</strong><span>{numbers(food)}</span>
        <small>{[STATUS[food.status], food.reports ? `${food.reports} ${food.reports === 1 ? 'person says' : 'people say'} the numbers are wrong` : '', food.disputed ? 'Two sites disagree' : '', food.similar ? `Similar to ${food.similar}` : ''].filter(Boolean).join(' · ')}</small>
      </button></li>)}</ul>
    </State>
    {open && !removing && <Drawer title={open.name} onClose={() => show(null)}>
      <h2>{open.name}</h2>
      <p className="adm-sub">{STATUS[open.status]}, version {open.version}. Per 100 g: {numbers(open)}.</p>
      {open.urls.map(url => <p key={url}><a href={url} target="_blank" rel="noreferrer noopener">{new URL(url).hostname}</a></p>)}
      {problem && <p className="adm-state adm-state-error" role="alert">{problem}</p>}
      {open.editable ? <>
        {open.status !== 'approved' && <button type="button" className="adm-btn adm-btn-primary" disabled={busy} onClick={() => void decide({ action: 'approve' })}>Approve these numbers</button>}
        <form className="adm-learned-form" onSubmit={correct}><h3>Correct the numbers, per 100 g</h3>
          {FIELDS.map(([key, label, max]) => <label key={key}>{label}<input name={key} type="number" min="0" max={max} step="any" required={key !== 'fiber'} defaultValue={open[key] ?? ''} /></label>)}
          <p className="adm-footnote">Saved meals keep the numbers they were saved with.</p>
          <button className="adm-btn adm-btn-ghost" disabled={busy}>Save correction</button></form>
        <div className="adm-learned-form"><h3>Same food as another one?</h3>
          <label>Keep this food instead<select value={into} onChange={event => setInto(event.target.value)}><option value="">Choose a food</option>{items.filter(food => food.id !== open.id).map(food => <option key={food.id} value={food.id}>{food.name}</option>)}</select></label>
          <button type="button" className="adm-btn adm-btn-ghost" disabled={busy || !into} onClick={() => void decide({ action: 'merge', into: Number(into) })}>Merge into it</button></div>
        <button type="button" className="adm-btn adm-btn-danger" disabled={busy} onClick={() => setRemoving(true)}>Remove food</button>
      </> : <p>This is one of our own recipes. Change it in build-food-library.mjs, then release.</p>}
      {open.reports > 0 && <button type="button" className="adm-btn adm-btn-ghost" disabled={busy} onClick={() => void decide({ action: 'dismiss' })}>The numbers are right, close the reports</button>}
    </Drawer>}
    {open && removing && <Confirm title={`Remove ${open.name}?`} action="Remove food" danger busy={busy} onConfirm={() => void decide({ action: 'remove' })} onClose={() => setRemoving(false)}>It disappears from search and scans. The app will not learn it from the same page again. Saved meals stay as they are.</Confirm>}
  </Card>;
}
