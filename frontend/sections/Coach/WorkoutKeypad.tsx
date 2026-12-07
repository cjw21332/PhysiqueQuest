'use client';
import { Icon } from '../Home/icons';

import { useEffect, useRef, useState } from 'react';

export default function WorkoutKeypad({ field, value, unit, onApply, onClose }: {
  field: 'weight' | 'reps'; value: string; unit: 'kg' | 'lbs';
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
    set(field === 'reps' && next === 0 ? '' : String(next));
  };
  const apply = () => {
    const number = Number(text);
    if (field === 'weight' && text === '') { onApply('', selectedUnit); onClose(); return; }
    if (field === 'reps' ? !text || !Number.isInteger(number) || number < 1 || number > 1000 : !Number.isFinite(number) || number < 0 || number > (selectedUnit === 'kg' ? 1000 : 2204.62)) {
      setError(field === 'reps' ? 'Enter 1–1000 whole reps.' : 'Enter a weight up to 1000 kg / 2204.62 lbs.'); return;
    }
    onApply(text, selectedUnit); onClose();
  };
  const steps = field === 'reps' ? [-1, 1] : selectedUnit === 'kg' ? [-2.5, -1.25, 1.25, 2.5] : [-5, -2.5, 2.5, 5];
  return <>
    <div className="keypad-backdrop" aria-hidden="true" onClick={onClose}/>
    <section ref={panel} tabIndex={-1} className="workout-keypad" aria-labelledby="keypad-title" onKeyDown={event => {
      if (event.key === 'Escape') { event.preventDefault(); onClose(); return; }
      if (event.key === 'Enter' && event.target === panel.current) { event.preventDefault(); apply(); return; }
      if (/^\d$/.test(event.key) || event.key === '.' || event.key === ',' || event.key === 'Backspace') { event.preventDefault(); enter(event.key === ',' ? '.' : event.key); }
    }}>
      <span className="keypad-grip" aria-hidden="true"/>
      <header><h2 id="keypad-title">{field === 'weight' ? 'Weight' : 'Reps'}</h2><button type="button" className="keypad-cancel" onClick={onClose}>Cancel</button></header>
      <div className="keypad-display">
        <output aria-live="polite" className={text ? '' : 'is-empty'}>{text || '0'}<small>{field === 'weight' ? selectedUnit : 'reps'}</small></output>
        <button type="button" className="keypad-clear" onClick={() => set('')}>Clear</button>
      </div>
      {field === 'weight' && <div className="keypad-units" role="group" aria-label="Weight unit">{(['lbs', 'kg'] as const).map(next => <button key={next} type="button" aria-pressed={selectedUnit === next} onClick={() => {
        if (next === selectedUnit) return;
        const source = conversionSource.current;
        if (source.text !== '') setText(next === source.unit ? source.text : String(Math.round(Number(source.text) * (next === 'lbs' ? 2.2046226218 : 1 / 2.2046226218) * 100) / 100));
        setError(''); setSelectedUnit(next); setReplace(true);
      }}>{next}</button>)}</div>}
      <div className="keypad-nudges" role="group" aria-label={field === 'weight' ? `Adjust weight in ${selectedUnit}` : 'Adjust reps'}>{steps.map(step => <button key={step} type="button" aria-label={`${step > 0 ? 'Add' : 'Subtract'} ${Math.abs(step)} ${field === 'weight' ? selectedUnit : 'rep'}`} onClick={() => nudge(step)}>{step > 0 ? '+' : '−'}{Math.abs(step)}</button>)}</div>
      <div className="keypad-digits">{['1','2','3','4','5','6','7','8','9',field === 'weight' ? '.' : '', '0','Backspace'].map((key, index) => key === 'Backspace'
        ? <button key={index} type="button" className="keypad-erase" disabled={!text} aria-label="Delete last digit" onClick={() => enter(key)}><Icon name="backspace" size={24}/></button>
        : <button key={index} type="button" disabled={!key} aria-label={key === '.' ? 'Decimal point' : key || 'Unused key'} onClick={() => enter(key)}>{key}</button>)}</div>
      {error && <p className="keypad-error" role="alert"><Icon name="warning" size={16}/>{error}</p>}
      <button type="button" className="keypad-done" onClick={apply}>Done</button>
    </section>
  </>;
}
