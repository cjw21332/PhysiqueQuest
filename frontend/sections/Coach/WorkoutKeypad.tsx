'use client';
import { Icon } from '../Home/icons';

import { useEffect, useRef, useState } from 'react';

export type EffortScale = 'rpe' | 'rir';
const EFFORT_KEY = 'pq-effort-scale';
export const readEffortScale = (): EffortScale => { try { return localStorage.getItem(EFFORT_KEY) === 'rir' ? 'rir' : 'rpe'; } catch { return 'rpe'; } };
/** "RPE 8" or "RIR 2" for a stored RPE; RIR is 10 − RPE, so RPE 5 and below reads as "RIR 5+". */
export const effortLabel = (rpe: number, scale: EffortScale) => scale === 'rpe' ? `RPE ${rpe}` : rpe <= 5 ? 'RIR 5+' : `RIR ${10 - rpe}`;

export default function WorkoutKeypad(props: {
  field: 'weight' | 'reps' | 'seconds' | 'effort'; value: string; unit: 'kg' | 'lbs';
  onApply: (value: string, unit: 'kg' | 'lbs') => void; onClose: () => void;
}) {
  return props.field === 'effort' ? <EffortPad value={props.value} onApply={value => props.onApply(value, props.unit)} onClose={props.onClose}/> : <NumberPad {...props} field={props.field}/>;
}

/** Effort for one working set: quick picks on the RPE or RIR scale. Always saved as RPE. */
function EffortPad({ value, onApply, onClose }: { value: string; onApply: (rpe: string) => void; onClose: () => void }) {
  const panel = useRef<HTMLElement>(null);
  const [rpe, setRpe] = useState(value);
  const [scale, setScale] = useState<EffortScale>(readEffortScale);
  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    panel.current?.focus();
    return () => { if (previous?.isConnected) previous.focus(); };
  }, []);
  const choose = (next: EffortScale) => { setScale(next); try { localStorage.setItem(EFFORT_KEY, next); } catch { /* the choice still applies to this sheet */ } };
  const picks = scale === 'rpe' ? [5, 6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10] : [5, 6, 7, 8, 9, 10];
  const hint = scale === 'rpe' ? 'Rate of perceived exertion. 10 means no reps left in the tank.' : 'Reps in reserve: how many more clean reps you could have done.';
  return <>
    <div className="keypad-backdrop" aria-hidden="true" onClick={onClose}/>
    <section ref={panel} tabIndex={-1} className="workout-keypad is-effort" aria-labelledby="keypad-title" onKeyDown={event => { if (event.key === 'Escape') { event.preventDefault(); onClose(); } }}>
      <span className="keypad-grip" aria-hidden="true"/>
      <header><h2 id="keypad-title">Effort</h2><button type="button" className="keypad-cancel" onClick={onClose}>Cancel</button></header>
      <div className="keypad-display">
        <output aria-live="polite" className={rpe ? '' : 'is-empty'}>{rpe ? effortLabel(Number(rpe), scale) : scale.toUpperCase()}</output>
        <button type="button" className="keypad-clear" onClick={() => setRpe('')}>Clear</button>
      </div>
      <div className="keypad-units" role="group" aria-label="Effort scale">{(['rpe', 'rir'] as const).map(next => <button key={next} type="button" aria-pressed={scale === next} onClick={() => choose(next)}>{next.toUpperCase()}</button>)}</div>
      <p className="keypad-hint">{hint}</p>
      <div className={`keypad-picks is-${scale}`} role="group" aria-label={scale === 'rpe' ? 'RPE' : 'Reps in reserve'}>{picks.map(pick => <button key={pick} type="button" aria-pressed={Number(rpe) === pick} aria-label={effortLabel(pick, scale)} onClick={() => setRpe(String(pick))}>{scale === 'rpe' ? pick : pick === 5 ? '5+' : 10 - pick}</button>)}</div>
      <button type="button" className="keypad-done" onClick={() => { onApply(rpe); onClose(); }}>Done</button>
    </section>
  </>;
}

function NumberPad({ field, value, unit, onApply, onClose }: {
  field: 'weight' | 'reps' | 'seconds'; value: string; unit: 'kg' | 'lbs';
  onApply: (value: string, unit: 'kg' | 'lbs') => void; onClose: () => void;
}) {
  const panel = useRef<HTMLElement>(null);
  const [text, setText] = useState(value);
  const [selectedUnit, setSelectedUnit] = useState(unit);
  const [replace, setReplace] = useState(true);
  const [error, setError] = useState('');
  // Keep the last entered value as the conversion source so switching units
  // repeatedly does not compound display rounding.
  const conversionSource = useRef<{ text: string; unit: 'kg' | 'lbs' }>({ text: value, unit });
  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    panel.current?.focus();
    return () => { if (previous?.isConnected) previous.focus(); };
  }, []);
  const set = (next: string) => { setText(next); conversionSource.current = { text: next, unit: selectedUnit }; setReplace(false); setError(''); };
  const enter = (key: string) => {
    if (key === 'Backspace') { set(text.slice(0, -1)); return; }
    if (!/^\d$/.test(key) && !(key === '.' && field === 'weight')) return;
    const candidate = (replace ? '' : text) + key;
    set(candidate.length <= 8 && /^\d*(\.\d*)?$/.test(candidate) ? (candidate === '.' ? '0.' : candidate) : text);
  };
  const nudge = (delta: number) => {
    const next = Math.max(0, Math.round(((Number(text) || 0) + delta) * 100) / 100);
    set(field !== 'weight' && next === 0 ? '' : String(next));
  };
  const apply = () => {
    const number = Number(text);
    if (field === 'weight' && text === '') { onApply('', selectedUnit); onClose(); return; }
    const most = field === 'reps' ? 1000 : 3600;
    if (field !== 'weight' ? !text || !Number.isInteger(number) || number < 1 || number > most : !Number.isFinite(number) || number < 0 || number > (selectedUnit === 'kg' ? 1000 : 2204.62)) {
      setError(field !== 'weight' ? `Enter 1 to ${most} whole ${field}.` : 'Enter a weight up to 1000 kg / 2204.62 lbs.'); return;
    }
    onApply(text, selectedUnit); onClose();
  };
  const steps = field === 'reps' ? [-1, 1] : field === 'seconds' ? [-5, 5] : selectedUnit === 'kg' ? [-2.5, -1.25, 1.25, 2.5] : [-5, -2.5, 2.5, 5];
  return <>
    <div className="keypad-backdrop" aria-hidden="true" onClick={onClose}/>
    <section ref={panel} tabIndex={-1} className="workout-keypad" aria-labelledby="keypad-title" onKeyDown={event => {
      if (event.key === 'Escape') { event.preventDefault(); onClose(); return; }
      if (event.key === 'Enter' && event.target === panel.current) { event.preventDefault(); apply(); return; }
      if (/^\d$/.test(event.key) || event.key === '.' || event.key === ',' || event.key === 'Backspace') { event.preventDefault(); enter(event.key === ',' ? '.' : event.key); }
    }}>
      <span className="keypad-grip" aria-hidden="true"/>
      <header><h2 id="keypad-title">{field === 'weight' ? 'Weight' : field === 'reps' ? 'Reps' : 'Seconds'}</h2><button type="button" className="keypad-cancel" onClick={onClose}>Cancel</button></header>
      <div className="keypad-display">
        <output aria-live="polite" className={text ? '' : 'is-empty'}>{text || '0'}<small>{field === 'weight' ? selectedUnit : field === 'reps' ? 'reps' : 'sec'}</small></output>
        <button type="button" className="keypad-clear" onClick={() => set('')}>Clear</button>
      </div>
      {field === 'weight' && <div className="keypad-units" role="group" aria-label="Weight unit">{(['lbs', 'kg'] as const).map(next => <button key={next} type="button" aria-pressed={selectedUnit === next} onClick={() => {
        if (next === selectedUnit) return;
        const source = conversionSource.current;
        if (source.text !== '') setText(next === source.unit ? source.text : String(Math.round(Number(source.text) * (next === 'lbs' ? 2.2046226218 : 1 / 2.2046226218) * 100) / 100));
        setError(''); setSelectedUnit(next); setReplace(true);
      }}>{next}</button>)}</div>}
      <div className="keypad-nudges" role="group" aria-label={field === 'weight' ? `Adjust weight in ${selectedUnit}` : `Adjust ${field}`}>{steps.map(step => <button key={step} type="button" aria-label={`${step > 0 ? 'Add' : 'Subtract'} ${Math.abs(step)} ${field === 'weight' ? selectedUnit : field === 'reps' ? 'rep' : 'seconds'}`} onClick={() => nudge(step)}>{step > 0 ? '+' : '−'}{Math.abs(step)}</button>)}</div>
      <div className="keypad-digits">{['1','2','3','4','5','6','7','8','9',field === 'weight' ? '.' : '', '0','Backspace'].map((key, index) => key === 'Backspace'
        ? <button key={index} type="button" className="keypad-erase" disabled={!text} aria-label="Delete last digit" onClick={() => enter(key)}><Icon name="backspace" size={24}/></button>
        : <button key={index} type="button" disabled={!key} aria-label={key === '.' ? 'Decimal point' : key || 'Unused key'} onClick={() => enter(key)}>{key}</button>)}</div>
      {error && <p className="keypad-error" role="alert"><Icon name="warning" size={16}/>{error}</p>}
      <button type="button" className="keypad-done" onClick={apply}>Done</button>
    </section>
  </>;
}
