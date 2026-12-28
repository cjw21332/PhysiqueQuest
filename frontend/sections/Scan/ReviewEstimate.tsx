'use client';
import { titleCase } from '../../lib/titleCase';

import { useEffect, useRef, useState } from 'react';
import { api, SCAN_TIMEOUT_MS, type FoodCandidate, type FoodDetail, type ScanAnalysis, type ScannedItem } from '../../lib/api';
import { Icon } from '../Home/icons';
import { mealNames, type MealName } from './types';
import { defaultMeal } from './defaultMeal';
import { scaleScannedItems } from './nutritionPresentation';
import { isOurFood } from '../../lib/foodLibrary';
import FoodNameSearch from './FoodNameSearch';
import ReportFood from './ReportFood';
import PageBar from '../../components/PageBar';

const WAITING_HINTS = [
  { after: 10, text: 'Identifying your food…' },
  { after: 25, text: 'Still analysing. Your photo is safe to review when it is ready.' },
  { after: 45, text: `Still working. We stop waiting at ${SCAN_TIMEOUT_MS / 1000} seconds and you can try again.` },
];
const portions = [.5, 1, 1.5, 2];
const SERVINGS = [[.5, '½'], [1, '1'], [1.5, '1½'], [2, '2'], [3, '3']] as const;
/** Published photo estimates miss the weight by about a third, so the range is honest about that. */
/** The site behind a web estimate, or '' for our own and USDA records. */
const webSite = (source = '') => /^(?:Reviewed web|Web) nutrition[^:]*: https:\/\/(?:www\.)?([^/]+)/.exec(source)?.[1] ?? '';
const likelyRange = (grams: number) => [.7, 1.3].map(share => Math.max(5, Math.round(grams * share / 5) * 5)).join(' to ');
const massUnits = { g: 1, kg: 1000, oz: 28.349523125, lb: 453.59237 } as const;
type MassUnit = keyof typeof massUnits;

export default function ReviewEstimate({ imageUrl, status, analysis, error, onBack, onRetake, onRetry, onAddManual, onSave, preview = false, mode = 'meal' }: {
  imageUrl: string; status: 'loading' | 'ready' | 'error'; analysis: ScanAnalysis | null; error: string;
  onBack: () => void; onRetake: () => void; onRetry: () => void; onAddManual: (meal: MealName) => void;
  onSave: (meal: MealName, items: ScannedItem[]) => void | Promise<void>; preview?: boolean; mode?: 'meal' | 'label';
}) {
  const label = mode === 'label';
  const [meal, setMeal] = useState<MealName>(defaultMeal);
  const [portion, setPortion] = useState(1);
  const [excluded, setExcluded] = useState<number[]>([]);
  const [weights, setWeights] = useState<Record<number, string>>({});
  const [elapsed, setElapsed] = useState(0);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [replacements, setReplacements] = useState<Record<number, ScannedItem>>({});
  const [added, setAdded] = useState<ScannedItem[]>([]);
  const [editing, setEditing] = useState<number | 'new' | null>(null);
  const [draftName, setDraftName] = useState('');
  const [draftWeight, setDraftWeight] = useState('');
  const [draftUnit, setDraftUnit] = useState<MassUnit>('g');
  const [draftPreparation, setDraftPreparation] = useState('');
  const [draftOil, setDraftOil] = useState('');
  const [draftDetail, setDraftDetail] = useState<FoodDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');
  const [answer, setAnswer] = useState<'yes' | 'no' | null>(null);
  const [openRows, setOpenRows] = useState<number[]>([]);
  const detailRequest = useRef(0);
  const editorRef = useRef<HTMLElement>(null);
  // The editor opens in place; bring it up inside Scan's own scroller so it is not hidden behind Save.
  useEffect(() => {
    const element = editorRef.current, scroller = element?.closest('.scan-content');
    if (element && scroller) scroller.scrollTop += element.getBoundingClientRect().top - scroller.getBoundingClientRect().top - 12;
  }, [editing]);
  const items = [...(analysis?.items ?? []).map((item, index) => replacements[index] ?? item), ...added];
  const saveable = items.map((item, index) => ({ item, index }));
  useEffect(() => { setAnswer(null); setOpenRows([]); setExcluded([]); setWeights({}); setReplacements({}); setAdded([]); setEditing(null); detailRequest.current++; setPortion(1); setSaveError(''); }, [analysis?.request_id]); // Numbers arriving after the names must not undo a correction.
  useEffect(() => {
    if (status !== 'loading') { setElapsed(0); return; }
    const startedAt = Date.now(); setElapsed(0);
    const id = window.setInterval(() => setElapsed(Math.floor((Date.now() - startedAt) / 1000)), 1000);
    return () => window.clearInterval(id);
  }, [status]);
  const hint = WAITING_HINTS.filter(step => elapsed >= step.after).pop()?.text;
  const invalidWeight = saveable.some(({ item, index }) => !excluded.includes(index) && (weights[index] === '' || !Number.isFinite(Number(weights[index] ?? item.est_weight_g)) || Number(weights[index] ?? item.est_weight_g) < 1 || Number(weights[index] ?? item.est_weight_g) * portion < 1 || Number(weights[index] ?? item.est_weight_g) * portion > 5000));
  const included = scaleScannedItems(saveable.filter(({ index }) => !excluded.includes(index)).map(({ item, index }) => {
    const weight = weights[index] === undefined ? item.est_weight_g : Number(weights[index]);
    const base = item.found ? item : { ...item, kcal: null, protein_g: null, carbs_g: null, fat_g: null };
    const corrected = weights[index] !== undefined || portion !== 1;
    const scaled = scaleScannedItems([base], Number.isFinite(weight) && weight > 0 ? weight / item.est_weight_g : 1)[0];
    if (weights[index] !== undefined || portion !== 1) { delete scaled.entered_quantity; delete scaled.entered_unit; }
    return { ...scaled, ...(corrected ? { weight_corrected: true, evidence: { name: item.evidence?.name ?? 'unknown', quantity: 'user_confirmed' as const, preparation: item.evidence?.preparation ?? 'unknown', added_oil: item.evidence?.added_oil ?? 'unknown' } } : {}) };
  }), portion);
  const total = (key: 'kcal' | 'protein_g' | 'carbs_g' | 'fat_g') => !included.length || included.some(item => item[key] == null) ? null : included.reduce((sum, item) => sum + item[key]!, 0);
  const knownTotal = (key: 'kcal' | 'protein_g' | 'carbs_g' | 'fat_g') => {
    const values = included.map(item => item[key]).filter((value): value is number => value !== null && Number.isFinite(value));
    return values.length ? values.reduce((sum, value) => sum + value, 0) : null;
  };
  const totals = { kcal: total('kcal'), protein: total('protein_g'), carbs: total('carbs_g'), fat: total('fat_g') };
  const incomplete = Object.values(totals).some(value => value === null);
  const toggle = (index: number) => setExcluded(current => current.includes(index) ? current.filter(value => value !== index) : [...current, index]);
  /** Foods still waiting for their numbers, unless the user already replaced or excluded them. */
  const waiting = (index: number) => !!analysis?.pending?.includes(index) && !replacements[index];
  const stillWaiting = items.some((_, index) => waiting(index) && !excluded.includes(index));
  const question = analysis?.question, asked = question && analysis.items[question.item];
  const askable = !!question && !!asked && !excluded.includes(question.item) && [asked.fdc_id, question.if_no.fdc_id].includes(items[question.item]?.fdc_id);
  const reply = (value: 'yes' | 'no') => {
    if (!question || !asked) return;
    setAnswer(value);
    setReplacements(current => {
      const next = { ...current };
      if (value === 'yes') { delete next[question.item]; return next; }
      const { evidence } = asked, { per_100g: per } = question.if_no;
      const swapped: ScannedItem = { ...asked, ...question.if_no, food_name: question.if_no.description, identification_method: 'corrected',
        evidence: { name: 'user_confirmed', quantity: evidence?.quantity ?? 'unknown', preparation: evidence?.preparation ?? 'unknown', added_oil: evidence?.added_oil ?? 'unknown' } };
      next[question.item] = { ...swapped, ...Object.fromEntries((['kcal', 'protein_g', 'carbs_g', 'fat_g'] as const).map(key => [key, per[key] === null ? null : per[key]! * asked.est_weight_g / 100])) };
      return next;
    });
  };
  /** The usual serving still applies after answering the question, not after choosing another food. */
  const servingOf = (index: number) => { const original = analysis?.items[index]; return original && (items[index].fdc_id === original.fdc_id || (question?.item === index && items[index].fdc_id === question.if_no.fdc_id)) ? analysis?.servings?.[index] : undefined; };
  const openEditor = (index: number | 'new') => {
    detailRequest.current++; setDetailLoading(false); setDetailError(''); setDraftDetail(null);
    setDraftName(index === 'new' ? '' : items[index].food_name);
    const item = index === 'new' ? undefined : items[index];
    const priorUnit = index !== 'new' && weights[index] === undefined ? item?.entered_unit : undefined;
    setDraftUnit(priorUnit ?? 'g');
    setDraftWeight(index === 'new' ? '' : String(priorUnit && item?.entered_quantity !== undefined ? item.entered_quantity : weights[index] ?? item!.est_weight_g));
    setDraftPreparation(index === 'new' ? '' : items[index].preparation_correction ?? '');
    setDraftOil(index === 'new' ? '' : items[index].added_oil_correction ?? '');
    setEditing(index);
  };
  const selectFood = async (food: FoodCandidate) => {
    const request = ++detailRequest.current;
    setDraftName(food.description.slice(0, 120)); setDraftDetail(null); setDetailError(''); setDetailLoading(true);
    try { const detail = await api.getFoodDetail(food.fdc_id); if (request === detailRequest.current) setDraftDetail(detail); }
    catch (err) { if (request === detailRequest.current) setDetailError(err instanceof Error ? err.message : 'Nutrition lookup failed.'); }
    finally { if (request === detailRequest.current) setDetailLoading(false); }
  };
  const applyEdit = () => {
    const weight = Number(draftWeight) * massUnits[draftUnit];
    if (editing === null || !draftName.trim() || !Number.isFinite(weight) || weight < 1 || weight > 5000 || detailLoading) return;
    const previous = editing === 'new' ? undefined : items[editing];
    const nameChanged = !previous || draftName.trim() !== previous.food_name;
    const weightChanged = !previous || !!previous.weight_corrected || weights[editing as number] !== undefined || weight !== previous.est_weight_g;
    const preserveMatch = !!previous && !nameChanged && !draftDetail;
    const per = draftDetail?.per_100g ?? (preserveMatch ? previous?.per_100g : undefined);
    const preparation = draftPreparation.trim();
    const oil = draftOil.trim();
    const item: ScannedItem = { food_name: draftName.trim(), est_weight_g: weight, confidence: previous?.confidence ?? 0,
      entered_quantity: Number(draftWeight), entered_unit: draftUnit,
      ...(previous?.evidence_ref ? { evidence_ref: previous.evidence_ref } : {}),
      ...(preparation ? { preparation_correction: preparation } : {}), ...(oil ? { added_oil_correction: oil } : {}),
      identification_method: editing === 'new' ? 'manual' : nameChanged ? 'corrected' : previous?.identification_method ?? 'ai', weight_corrected: weightChanged, found: !!draftDetail || (preserveMatch && !!previous?.found),
      evidence: { name: nameChanged ? 'user_confirmed' : previous?.evidence?.name ?? 'unknown', quantity: weightChanged ? 'user_confirmed' : previous?.evidence?.quantity ?? 'unknown', preparation: preparation ? 'user_confirmed' : previous?.evidence?.preparation ?? 'unknown', added_oil: oil ? 'user_confirmed' : previous?.evidence?.added_oil ?? 'unknown' },
      ...(draftDetail ? { fdc_id: draftDetail.fdc_id, description: draftDetail.description, per_100g: draftDetail.per_100g } : preserveMatch ? { fdc_id: previous?.fdc_id, nutrition_ref: previous?.nutrition_ref, nutrition_source: previous?.nutrition_source, description: previous?.description, per_100g: previous?.per_100g } : {}),
      kcal: per?.kcal == null ? null : per.kcal * weight / 100, protein_g: per?.protein_g == null ? null : per.protein_g * weight / 100,
      carbs_g: per?.carbs_g == null ? null : per.carbs_g * weight / 100, fat_g: per?.fat_g == null ? null : per.fat_g * weight / 100 };
    if (editing === 'new') setAdded(current => [...current, item]);
    else {
      const originalCount = analysis?.items.length ?? 0;
      if (editing < originalCount) setReplacements(current => ({ ...current, [editing]: item }));
      else setAdded(current => current.map((entry, index) => index === editing - originalCount ? item : entry));
      setWeights(current => { const next = { ...current }; delete next[editing]; return next; });
    }
    setEditing(null);
  };
  const save = async () => {
    if (saving || !included.length || invalidWeight) return;
    setSaving(true); setSaveError('');
    try { await onSave(meal, included); }
    catch (err) { setSaveError(err instanceof Error ? err.message : 'Could not save the entry. Try again.'); }
    finally { setSaving(false); }
  };
  /** One food as it will be saved: the typed or tapped weight, times the portion for all foods. */
  const shownOf = (index: number) => { const item = items[index]; return scaleScannedItems([item], (Number(weights[index] ?? item.est_weight_g) || item.est_weight_g) / item.est_weight_g * portion)[0]; };
  const editor = <section ref={editorRef} className="k-group is-pad sn-editor" aria-label={editing === 'new' ? 'Add missing food' : 'Change food'}>
          <h3>{editing === 'new' ? 'Add missing food' : 'Change food'}</h3>
          <FoodNameSearch value={draftName} disabled={detailLoading} onChange={value => { detailRequest.current++; setDraftName(value); setDraftDetail(null); setDetailError(''); setDetailLoading(false); }} onSelect={food => void selectFood(food)}/>
          {detailLoading && <p className="k-note" role="status">Loading nutrition…</p>}
          {detailError && <p className="k-error" role="alert">{detailError}</p>}
          <p className="sn-small">{draftDetail ? `Selected: ${draftDetail.description}` : 'Choose a matching record, or keep this name with nutrition unavailable.'}</p>
          <div className="sn-grid">
          <label className="k-field">Quantity<input className="k-input" type="number" min="0.000001" step="any" value={draftWeight} onChange={event => setDraftWeight(event.target.value)} /></label>
          <label className="k-field">Mass unit<select className="k-input" value={draftUnit} onChange={event => { const next = event.target.value as MassUnit; const grams = Number(draftWeight) * massUnits[draftUnit]; setDraftUnit(next); if (Number.isFinite(grams) && grams > 0) setDraftWeight(String(Number((grams / massUnits[next]).toFixed(6)))); }}>{Object.keys(massUnits).map(unit => <option key={unit} value={unit}>{unit}</option>)}</select></label>
          </div>
          {Number.isFinite(Number(draftWeight) * massUnits[draftUnit]) && <p className="sn-small">Equivalent weight: {(Number(draftWeight) * massUnits[draftUnit]).toFixed(1)} g.</p>}
          <label className="k-field">Preparation (optional)<input className="k-input" type="text" maxLength={120} value={draftPreparation} onChange={event => setDraftPreparation(event.target.value)} placeholder="For example, grilled" /></label>
          <label className="k-field">Added oil or cooking fat (optional)<input className="k-input" type="text" maxLength={200} value={draftOil} onChange={event => setDraftOil(event.target.value)} placeholder="For example, 1 tsp olive oil or no added oil" /></label>
          <p className="sn-small">These notes do not change nutrition automatically. Choose a matching food or add oil as a separate item if needed.</p>
          <div className="sn-dock-row"><button type="button" className="pq-button" onClick={() => { detailRequest.current++; setEditing(null); }}>Cancel</button>
          <button type="button" className="pq-button" disabled={detailLoading || !draftName.trim() || !draftWeight || !Number.isFinite(Number(draftWeight)) || Number(draftWeight) * massUnits[draftUnit] < 1 || Number(draftWeight) * massUnits[draftUnit] > 5000} onClick={applyEdit}>Use food</button></div>
        </section>;
  return <div className="k-page sn-has-dock sn-review k-enter">
    <div className="sn-shot">
      <PageBar title={label ? 'Review label values' : 'Review your meal'} onBack={onBack} backLabel="Back to Nutrition"><button type="button" className="k-text" onClick={onRetake}><Icon name="retake" size={16}/> Retake</button></PageBar>
      <div className={`sn-photo${label ? ' is-label' : ''}`}>
        {imageUrl ? <img src={imageUrl} alt="Meal photo for review"/> : <Icon name="image" size={24}/>}
      </div>
    </div>
    <div className="sn-sheet">
      {status === 'loading' && <div className="sn-stack" role="status"><h3 className="sn-state">{label ? 'Reading the label' : 'Analysing your meal'}</h3><p className="sn-wait" aria-hidden="true"><span className="sn-spinner"/><span>Waiting for the result · {elapsed}s</span></p>{hint && <p className="k-note">{hint}</p>}<span className="k-track sn-progress" aria-hidden="true"><span style={{ width: `${Math.min(100, elapsed / (SCAN_TIMEOUT_MS / 1000) * 100)}%` }}/></span></div>}
      {status === 'error' && <div className="k-notice is-danger sn-stack" role="alert"><b>{label ? 'Could not read this label' : 'Could not analyse this photo'}</b><p>{error}</p><button type="button" className="pq-button" onClick={onRetry}>Try again</button></div>}
      {status === 'ready' && !items.length && <div className="k-empty"><strong>No food recognised</strong><p>Try a clearer shot, or enter the meal manually.</p></div>}
      {status === 'ready' && items.length > 0 && <section className="sn-totals" aria-label="Meal nutrition">
        {([['Calories', totals.kcal, 'kcal', 'kcal']] as const).map(([name, value, unit, key]) => { const known = value === null ? knownTotal(key) : null; return <p key={name} className={`sn-total${value === null ? ' is-missing' : ''}`} data-macro={key}><span className="visually-hidden">{name} </span><b>{value !== null ? `${Math.round(value)} ${unit}` : known !== null ? `${Math.round(known)} ${unit} known` : 'Unavailable'}</b>{value === null && known !== null && <small> · Incomplete</small>}</p>; })}
        <p className="k-lead">{preview ? 'Sample estimate' : label ? 'Read from the label, for one serving' : 'Estimated from your photo'}</p>
        <div className="sn-grams">{([['Protein', totals.protein, 'protein_g'], ['Carbs', totals.carbs, 'carbs_g'], ['Fat', totals.fat, 'fat_g']] as const).map(([name, value, key]) => { const known = value === null ? knownTotal(key) : null; return <div key={key} data-macro={key} className={value === null ? 'is-missing' : undefined}><small>{name}</small><strong>{value !== null ? `${Math.round(value)} g` : known !== null ? `${Math.round(known)} g known` : 'Unavailable'}</strong></div>; })}</div>
        {stillWaiting ? <p className="sn-small" role="status">Adding the numbers for some foods. You can check names and amounts now.</p> : included.length > 0 && incomplete && <p className="sn-small sn-warn-text">Some foods have no nutrition match. Totals show known values only.</p>}
      </section>}
      {status === 'ready' && question && askable && <section className="k-group is-pad sn-choice sn-question"><h3 id="scan-question">{question.text}</h3><p className="sn-small">{titleCase(asked!.food_name)}. This changes the calories.</p><div className="k-chips" role="group" aria-labelledby="scan-question">{(['yes', 'no'] as const).map(value => <button type="button" key={value} className="k-chip" aria-pressed={answer === value} onClick={() => reply(value)}>{value === 'yes' ? 'Yes' : 'No'}</button>)}</div></section>}
      {status === 'ready' && !!items.length && <div><ul className="k-group sn-items" aria-label="Foods in your meal">
        {items.map((item, index) => { const open = openRows.includes(index) || editing === index, out = excluded.includes(index), shown = shownOf(index); return <li key={index} className={`${item.found || waiting(index) ? '' : 'unmatched'} ${out ? 'excluded' : ''}`}>
          <button type="button" className="k-row sn-food-row" aria-expanded={open} aria-controls={`scan-food-${index}`} onClick={() => setOpenRows(current => open ? current.filter(value => value !== index) : [...current, index])}>
            <span className="k-grow sn-item-name"><b>{titleCase(item.food_name)}</b><small>{out ? 'Not included' : !item.found ? waiting(index) ? 'Looking up nutrition…' : 'Nutrition unavailable' : `${Math.round(shown.est_weight_g)} g`}</small>{!label && item.identification_method !== 'manual' && item.identification_method !== 'corrected' && item.confidence > 0 && item.confidence < .8 && <small className="sn-warn-text">Estimate · {item.confidence >= .5 ? 'medium' : 'low'} confidence</small>}</span>
            <span className="sn-kcal">{item.found && shown.kcal != null && <><strong>{Math.round(shown.kcal)}</strong><span className="visually-hidden"> kcal</span></>}</span>
            <Icon name={open ? 'chevron-down' : 'chevron-right'} size={18}/>
          </button>
          <div id={`scan-food-${index}`} className="sn-item-body" hidden={!open}>
            {item.found && !!item.description && item.description.toLowerCase() !== item.food_name.toLowerCase() && <p className="sn-small">{item.description}</p>}
            {(() => { const usual = servingOf(index); return usual && <div className="sn-servings"><span className="sn-small" id={`serving-${index}`}>{usual.serving} is about {usual.serving_g} g. How many?</span><div className="k-chips" role="group" aria-labelledby={`serving-${index}`}>{SERVINGS.map(([count, text]) => { const grams = String(Math.round(usual.serving_g * count)); return <button type="button" key={count} className="k-chip" aria-pressed={weights[index] === grams} onClick={() => setWeights(current => ({ ...current, [index]: grams }))}>{text}</button>; })}</div></div>; })()}
            <label className="k-field"><span className="k-label">{label ? 'Serving size (g)' : 'Estimated weight (g)'}</span><input className="k-input" type="number" min="1" max="5000" step="any" inputMode="decimal" value={weights[index] ?? item.est_weight_g} onChange={event => setWeights(current => ({ ...current, [index]: event.target.value }))} aria-label={`${label ? 'Serving size' : 'Estimated weight'} for ${item.food_name} in grams`}/></label>
            {!label && !item.weight_corrected && weights[index] === undefined && item.evidence?.quantity !== 'user_confirmed' && item.identification_method !== 'manual' && <p className="sn-small">Likely {likelyRange(item.est_weight_g)} g.</p>}
            {!label && item.identification_method !== 'manual' && item.identification_method !== 'corrected' && item.confidence >= .8 && <p className="sn-small">Estimate · high confidence</p>}
            {webSite(item.nutrition_source) && <p className="sn-small">{item.nutrition_source!.startsWith('Web nutrition estimate') ? 'Web estimate from' : 'From'} {webSite(item.nutrition_source)}{item.nutrition_source!.startsWith('Web nutrition, two') ? '. Two sites agree.' : item.nutrition_source!.startsWith('Reviewed') ? '. Reviewed by our team.' : '.'}</p>}
            <div className="sn-item-actions"><button type="button" className="k-text" onClick={() => openEditor(index)}><Icon name="edit" size={15}/> Change food</button><button type="button" className="k-text" onClick={() => toggle(index)}><Icon name={out ? 'plus' : 'minus-circle'} size={15}/> {out ? 'Restore' : 'Exclude'}</button></div>
            {editing === index && editor}
            {item.found && <details><summary>Nutrition details</summary><p className="sn-small">{[shown.kcal != null && `${Math.round(shown.kcal)} kcal`, shown.protein_g != null && `${shown.protein_g.toFixed(1)} g protein`, shown.carbs_g != null && `${shown.carbs_g.toFixed(1)} g carbs`, shown.fat_g != null && `${shown.fat_g.toFixed(1)} g fat`, shown.per_100g?.fiber_g != null ? `${(shown.per_100g.fiber_g * shown.est_weight_g / 100).toFixed(1)} g fiber` : 'fiber unknown'].filter(Boolean).join(' · ')}</p>{isOurFood(item.fdc_id) && <ReportFood fdcId={item.fdc_id!}/>}</details>}
          </div>
        </li>; })}</ul>{analysis?.degraded && !(incomplete && !stillWaiting && included.length > 0) && <p className="k-notice">Some nutrition lookups failed. These values may be incomplete.</p>}</div>}
      <div className="sn-add-food">
        {status === 'ready' && <button type="button" className="k-text" onClick={() => openEditor('new')}><Icon name="plus" size={18}/> Add missing food</button>}
        <button type="button" className="k-text" onClick={() => onAddManual(meal)}><Icon name="search" size={18}/> Add manually</button>
      </div>
      {editing === 'new' && editor}
      {status === 'ready' && items.length > 0 && <>
        <section className="sn-choice"><h3>Meal</h3><div className="k-chips">{mealNames.map(option => <button type="button" key={option} aria-pressed={meal === option} className="k-chip" onClick={() => setMeal(option)}>{option}</button>)}</div></section>
        <section className="sn-choice"><h3>Portion size (all foods)</h3><div className="k-chips">{portions.map(value => <button type="button" key={value} aria-pressed={portion === value} className="k-chip" onClick={() => setPortion(value)}>{value}×</button>)}</div></section>
      </>}
      {status === 'ready' && items.length > 0 && <p className="k-notice">{label ? 'Values are read from the label for one serving. Check them against the package before saving.' : 'Food and portion sizes are estimates. Check them before saving.'}</p>}
      {invalidWeight && <p className="k-error" role="alert">Enter a weight between 1 and 5000 g for each included food.</p>}
    </div>
    <footer className="k-dock sn-dock-col">{saveError && <p className="k-error" role="alert">{saveError}</p>}<button type="button" className="pq-button is-primary" disabled={saving || editing !== null || status !== 'ready' || !included.length || invalidWeight || stillWaiting} onClick={()=>void save()}>{saving ? 'Saving…' : stillWaiting ? 'Adding numbers…' : saveError ? 'Try again' : `Save to ${meal.toLowerCase()}`}</button></footer>
  </div>;
}
