'use client';

import { useEffect, useRef } from 'react';
import { Icon } from '../Home/icons';

export type SetType = 'normal' | 'warmup' | 'drop' | 'failure';
export const SET_TYPES: Record<SetType, { badge?: string; label: string; hint: string }> = {
  normal: { label: 'Working set', hint: 'Your main sets for this exercise.' },
  warmup: { badge: 'W', label: 'Warm-up', hint: 'A lighter prep set before your working sets. No effort rating.' },
  drop: { badge: 'D', label: 'Drop set', hint: 'Right after a set, lower the weight and keep going.' },
  failure: { badge: 'F', label: 'To failure', hint: 'Push until you cannot finish another clean rep.' },
};
const TYPES = Object.keys(SET_TYPES) as SetType[];
export const setTypeBadge = (type: SetType, index: number) => SET_TYPES[type].badge ?? String(index + 1);

/** Replaces the system <select> sheet: each set type shows its badge, its name and what it means. Choosing closes it. */
export default function SetTypeSheet({ index, value, onChoose, onClose }: { index: number; value: SetType; onChoose: (type: SetType) => void; onClose: () => void }) {
  const options = useRef<(HTMLButtonElement | null)[]>([]);
  const initial = useRef(value);
  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    options.current[TYPES.indexOf(initial.current)]?.focus();
    return () => { if (previous?.isConnected) previous.focus(); };
  }, []);
  // Arrow keys move between options like a native radio group.
  const move = (from: number, step: number) => options.current[(from + step + TYPES.length) % TYPES.length]?.focus();
  return <>
    <div className="keypad-backdrop" aria-hidden="true" onClick={onClose}/>
    <section className="workout-keypad set-type-sheet" aria-labelledby="set-type-title" onKeyDown={event => { if (event.key === 'Escape') { event.preventDefault(); onClose(); } }}>
      <span className="keypad-grip" aria-hidden="true"/>
      <header><h2 id="set-type-title">Set {index + 1} type</h2><button type="button" className="keypad-cancel" onClick={onClose}>Cancel</button></header>
      <div className="set-type-options" role="radiogroup" aria-labelledby="set-type-title">
        {TYPES.map((type, position) => <button key={type} ref={element => { options.current[position] = element; }} type="button" role="radio" aria-checked={value === type} tabIndex={value === type ? 0 : -1} className={`set-type-option is-${type}`}
          onKeyDown={event => { if (event.key === 'ArrowDown' || event.key === 'ArrowRight') { event.preventDefault(); move(position, 1); } if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') { event.preventDefault(); move(position, -1); } }}
          onClick={() => { onChoose(type); onClose(); }}>
          <span className="set-type-badge" aria-hidden="true">{setTypeBadge(type, index)}</span>
          <span className="set-type-text"><strong>{SET_TYPES[type].label}</strong><small>{SET_TYPES[type].hint}</small></span>
          <span className="set-type-check" aria-hidden="true">{value === type && <Icon name="check" size={16}/>}</span>
        </button>)}
      </div>
    </section>
  </>;
}
