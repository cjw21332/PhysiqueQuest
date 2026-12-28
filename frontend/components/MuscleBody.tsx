'use client';

import { useEffect, useRef, useState } from 'react';
import BodyMap, { type MapPart } from './BodyMap';
import { bestSide, regionColor, REGION_NAMES } from '../lib/muscleRegions';
import type { muscleScene } from './muscleScene';
import './muscle-body.css';

type Side = 'front' | 'back';
/** Phones with 2 GB of memory or less keep the flat drawing. */
const weak = () => ((navigator as { deviceMemory?: number }).deviceMemory ?? 8) <= 2;

/** The body in 3D: swipe to turn, tap a muscle for its name. The flat drawing stands in where 3D cannot run. */
export default function MuscleBody({ parts, female, label, describe, onPick, focus }: {
  parts: MapPart[]; female: boolean; label: string;
  /** Words after a tapped muscle's name, such as its sets. */
  describe?: (slug: string) => string | undefined;
  onPick?: (slug: string) => void;
  /** Regions chosen elsewhere on the page: the body turns to show them. */
  focus?: string[];
}) {
  const canvas = useRef<HTMLCanvasElement>(null), scene = useRef<Awaited<ReturnType<typeof muscleScene>> | null>(null);
  const pick = useRef(onPick); pick.current = onPick;
  const [mode, setMode] = useState<'loading' | 'ready' | 'flat'>('loading');
  const [side, setSide] = useState<Side>(() => bestSide(parts.map(part => part.slug)));
  const [picked, setPicked] = useState('');
  const first = useRef(side);

  useEffect(() => {
    let active = true;
    const stop = () => { active = false; scene.current?.dispose(); scene.current = null; };
    const flat = () => { stop(); setMode('flat'); };
    if (weak()) { flat(); return; }
    void import('./muscleScene').then(module => module.muscleScene(canvas.current!, {
      onPick: slug => { setPicked(slug); if (slug) pick.current?.(slug); }, onTurn: setSide, onLost: flat,
    })).then(made => { if (!active) { made.dispose(); return; } scene.current = made; made.face(first.current, true); setMode('ready'); }).catch(() => { if (active) flat(); });
    return stop;
  }, []);

  const paint = JSON.stringify(parts.map(part => ({ slug: part.slug, side: part.side, color: regionColor(part.slug, part.intensity) })));
  useEffect(() => { if (mode === 'ready') scene.current?.paint(JSON.parse(paint)); }, [mode, paint]);
  const wanted = focus?.length ? bestSide(focus) : undefined, wantedKey = focus?.join();
  useEffect(() => { if (mode === 'ready' && wanted) scene.current?.face(wanted); }, [mode, wanted, wantedKey]);

  if (mode === 'flat') return <BodyMap parts={parts} female={female} label={label}/>;
  const words = picked && describe?.(picked);
  return <div className="mb-body">
    <div className="k-seg mb-sides" role="group" aria-label="Side of the body">{(['front', 'back'] as const).map(value => <button type="button" key={value} aria-pressed={side === value} onClick={() => scene.current?.face(value)}>{value === 'front' ? 'Front' : 'Back'}</button>)}</div>
    <canvas ref={canvas} role="img" aria-label={`${label} Swipe, or use the left and right arrow keys, to turn the body.`} tabIndex={0} data-ready={mode === 'ready' || undefined}
      onKeyDown={event => { const by = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0; if (by) { event.preventDefault(); scene.current?.turn(by * Math.PI / 4); } }}/>
    <p className="mb-name" role="status">{picked ? <><b>{REGION_NAMES[picked]}</b>{words && ` ${words}`}</> : mode === 'ready' ? 'Swipe to turn. Tap a muscle.' : 'Loading the body…'}</p>
  </div>;
}
