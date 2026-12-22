'use client';
import { useEffect, useRef } from 'react';
import { Icon } from '../Home/icons';

export default function FoodDescriptionDialog({ value, onChange, onClose, onAnalyse }: { value: string; onChange: (value: string) => void; onClose: () => void; onAnalyse: (description: string) => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { dialog.current?.showModal(); return () => { if (dialog.current?.open) dialog.current.close(); }; }, []);
  return <dialog ref={dialog} className="sn-dialog sn-describe" aria-labelledby="food-description-title" onCancel={event => { event.preventDefault(); onClose(); }}>
    <div className="sn-dialog-head"><h2 id="food-description-title">Describe your food</h2><button type="button" className="k-icon" onClick={onClose} aria-label="Close description"><Icon name="close" size={20}/></button></div>
    <div className="k-field">
      <label htmlFor="food-description">Food description (optional)</label>
      <textarea id="food-description" className="k-input" autoFocus maxLength={2000} value={value} onChange={event => onChange(event.target.value)} placeholder="e.g. 1 cup rice, fried egg" aria-describedby="food-description-help" />
    </div>
    <p id="food-description-help">Add portions, ingredients, or how it was cooked.</p>
    <button type="button" className="pq-button is-primary" onClick={() => onAnalyse(value.trim())}>Analyse food</button>
    <button type="button" className="pq-button" onClick={() => onAnalyse('')}>Skip &amp; Analyse</button>
  </dialog>;
}
