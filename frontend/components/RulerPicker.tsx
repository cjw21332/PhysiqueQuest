'use client';
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import './ruler-picker.css';

type Invalid = { 'aria-invalid'?: boolean; 'aria-describedby'?: string };
type Props = Invalid & {
  /** Exactly what was typed or picked; '' while there is no answer yet. Height in 'ft & in.' is total inches. */
  value: string;
  onChange: (value: string) => void;
  /** 'ft & in.' shows feet and inches; any other unit is shown as it is. */
  unit: string;
  min: number;
  max: number;
  step: number;
  label: string;
  /** Where the ruler rests, and the number shown in grey, while there is no answer. It is never saved by itself. */
  start?: number;
  /** Shown instead of `start` while there is no answer, for optional questions. */
  placeholder?: string;
  /** No swiping, arrow keys or typing. */
  disabled?: boolean;
};

export const FEET = 'ft & in.';
const decimals = (step: number) => String(step).split('.')[1]?.length ?? 0;
const plain = (value: number) => String(Number(value.toFixed(1)));
/** Feet and leftover inches, rounded first so 71.96 in is 6 ft 0 in and never 5 ft 12 in. */
export function feetAndInches(total: number) { const inches = Number(total.toFixed(1)); return { feet: Math.floor(inches / 12), inches: Number((inches % 12).toFixed(1)) }; }
const spoken = (value: number, unit: string) => { if (unit !== FEET) return `${plain(value)} ${unit}`; const { feet, inches } = feetAndInches(value); return `${feet} ft ${inches} in`; };

/** Changes a value's unit; switching back returns exactly what was there before, so nothing drifts. */
export function switchUnit(memory: Map<string, [string, string]>, key: string, value: string, convert: (value: number) => string) {
  const last = memory.get(key);
  const next = !value ? '' : last?.[1] === value ? last[0] : convert(Number(value));
  memory.set(key, [value, next]);
  return next;
}

/** A large number over a horizontal ruler. Swipe the ruler, use the arrow keys, or tap the number to type it. */
export default function RulerPicker({ value, onChange, unit, min, max, step, label, start = min, placeholder, disabled, ...invalid }: Props) {
  const shown = Number(value || start);
  return <div className={`rp${disabled ? ' is-disabled' : ''}`}>
    {unit === FEET ? <FeetNumber label={label} value={value} start={placeholder === undefined ? start : undefined} disabled={disabled} onChange={onChange} {...invalid}/>
      : <BigNumber label={label} unit={unit} value={value} min={min} max={max} decimal={step < 1 || value.includes('.') || unit === 'cm'} placeholder={placeholder ?? plain(start)} disabled={disabled} onChange={onChange} {...invalid}/>}
    <Ruler label={label} unit={unit} value={shown} answered={Boolean(value)} min={min} max={max} step={step} disabled={disabled} onChange={onChange}/>
  </div>;
}

function BigNumber({ label, value, unit, decimal, onChange, placeholder = '0', ...rest }: Invalid & { label: string; value: string; unit: string; min: number; max: number; decimal?: boolean; placeholder?: string; disabled?: boolean; onChange: (value: string) => void }) {
  const text = value || placeholder;
  const width = text.replace('.', '').length + (text.includes('.') ? .5 : 0); // a point is half as wide as a digit
  return <label className="ob-number"><input type="number" inputMode={decimal ? 'decimal' : 'numeric'} step={decimal ? '0.1' : '1'} placeholder={placeholder} value={value} {...rest} style={{ width: `${Math.max(1, width) * .94 + .05}ch` }} onChange={event => onChange(event.target.value)} aria-label={label}/><span>{unit}</span></label>;
}

function FeetNumber({ label, value, start, onChange, ...rest }: Invalid & { label: string; value: string; start?: number; disabled?: boolean; onChange: (value: string) => void }) {
  const [typed, setTyped] = useState<{ feet: string; inches: string; total: string } | null>(null);
  const parts = value ? feetAndInches(Number(value)) : null;
  // Keep half-typed text ("5", "") as typed; any other change of the value replaces it.
  const feet = typed?.total === value ? typed.feet : parts ? String(parts.feet) : '', inches = typed?.total === value ? typed.inches : parts ? String(parts.inches) : '';
  const resting = start === undefined ? null : feetAndInches(start);
  const type = (next: { feet: string; inches: string }) => {
    const total = next.feet || next.inches ? String(Number((Number(next.feet) * 12 + Number(next.inches)).toFixed(1))) : '';
    setTyped({ ...next, total }); onChange(total);
  };
  return <div className="ob-pair">
    <BigNumber label={`${label} in feet`} unit="ft" value={feet} min={0} max={8} placeholder={resting ? String(resting.feet) : '–'} onChange={next => type({ feet: next, inches })} {...rest}/>
    <BigNumber label={`${label} in inches`} unit="in" value={inches} min={0} max={11.9} decimal placeholder={resting ? String(value ? 0 : resting.inches) : '–'} onChange={next => type({ feet, inches: next })} {...rest}/>
  </div>;
}

/** Native scrolling over a tick background: only the labels near the pointer are real elements. */
function Ruler({ label, unit, value, answered, min, max, step, disabled, onChange }: { label: string; unit: string; value: number; answered: boolean; min: number; max: number; step: number; disabled?: boolean; onChange: (value: string) => void }) {
  const strip = useRef<HTMLDivElement>(null);
  // Everything is counted in whole steps, so repeated additions of 0.1 never drift.
  const first = Math.ceil(min / step - 1e-6), last = Math.floor(max / step + 1e-6);
  const gap = step < 0.2 ? 8 : 12, major = unit === FEET ? 12 : step < 1 ? Math.round(1 / step) : unit === 'cm' ? 10 : 5;
  const exact = Math.min(last, Math.max(first, value / step)), index = Math.round(exact);
  /** True only while a finger, wheel or mouse moves the strip, so code, rotation and resizing never change the answer. */
  const moving = useRef(false), holding = useRef(false), at = useRef(index), settle = useRef(0), buzzed = useRef(0);
  const [near, setNear] = useState(Math.round(index / major));
  const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const pick = (next: number) => { at.current = next; onChange((next * step).toFixed(decimals(step))); };

  useLayoutEffect(() => {
    if (moving.current || !strip.current) return;
    at.current = index;
    strip.current.scrollLeft = (exact - first) * gap;
    setNear(Math.round(exact / major));
  }, [exact, first, gap, major]);
  // In a dialog that is still closed the strip has no size and cannot scroll, so place it again once it gets one.
  const place = useRef(() => {});
  place.current = () => { if (!moving.current && strip.current) strip.current.scrollLeft = (exact - first) * gap; };
  useEffect(() => {
    const sized = new ResizeObserver(() => place.current());
    sized.observe(strip.current!);
    return () => { sized.disconnect(); window.clearTimeout(settle.current); };
  }, []);

  /** Once the strip stops, glide the last few pixels onto the nearest tick. */
  const rest = () => {
    window.clearTimeout(settle.current);
    settle.current = window.setTimeout(() => {
      if (holding.current || !moving.current || !strip.current) return;
      const target = (at.current - first) * gap;
      if (Math.abs(strip.current.scrollLeft - target) < 1) { moving.current = false; return; }
      strip.current.scrollTo({ left: target, behavior: still() ? 'instant' : 'smooth' });
    }, 110);
  };
  const onScroll = () => {
    const position = strip.current!.scrollLeft / gap + first;
    setNear(Math.round(position / major));
    if (!moving.current) return;
    rest();
    const next = Math.min(last, Math.max(first, Math.round(position)));
    if (next === at.current) return;
    const crossed = Math.floor(next / major) !== Math.floor(at.current / major) || step >= 1;
    pick(next);
    if (crossed && performance.now() - buzzed.current > 60 && !still()) { buzzed.current = performance.now(); navigator.vibrate?.(4); }
  };
  const begin = () => { if (disabled) return; moving.current = true; holding.current = true; };
  const end = () => { holding.current = false; rest(); };
  // A mouse cannot swipe a native scroller, so it drags it.
  const drag = (event: PointerEvent) => { if (event.pointerType === 'mouse' && holding.current) strip.current!.scrollLeft -= event.movementX; };
  const onKeyDown = (event: KeyboardEvent) => {
    if (disabled) return;
    const by = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: major, PageDown: -major }[event.key];
    const next = event.key === 'Home' ? first : event.key === 'End' ? last : by === undefined ? null
      // From a typed value between two ticks, the first press goes to the next tick in that direction.
      : by > 0 ? Math.floor(exact + 1e-6) + by : Math.ceil(exact - 1e-6) + by;
    if (next === null) return;
    event.preventDefault();
    moving.current = false;
    pick(Math.min(last, Math.max(first, next)));
  };

  const labels = Array.from({ length: 11 }, (_, offset) => near - 5 + offset).filter(item => item * major >= first && item * major <= last);
  return <div className="rp-ruler">
    <div ref={strip} className="rp-strip" role="slider" tabIndex={disabled ? -1 : 0} aria-disabled={disabled || undefined} aria-label={`${label} ruler`} aria-orientation="horizontal" aria-valuemin={min} aria-valuemax={max} aria-valuenow={value}
      aria-valuetext={`${spoken(value, unit)}${answered ? '' : ', not set yet'}`} onScroll={onScroll} onKeyDown={onKeyDown}
      onTouchStart={begin} onTouchEnd={end} onTouchCancel={end} onWheel={() => { if (!disabled) { moving.current = true; rest(); } }}
      onPointerDown={event => { if (event.pointerType === 'mouse') { begin(); event.currentTarget.setPointerCapture(event.pointerId); } }} onPointerMove={drag} onPointerUp={event => { if (event.pointerType === 'mouse') end(); }}>
      <div className="rp-track" style={{ width: `calc(100% + ${(last - first) * gap}px)` }}>
        <div className="rp-ticks" aria-hidden="true" style={{ width: (last - first) * gap + 2, backgroundSize: `${gap * major}px 34px, ${gap}px 18px`, backgroundPositionX: `${-((first % major) * gap)}px, 0` }}>
          {labels.map(item => <span key={item} style={{ left: (item * major - first) * gap + 1 }}>{unit === FEET ? `${item} ft` : plain(item * major * step)}</span>)}
        </div>
      </div>
    </div>
  </div>;
}
