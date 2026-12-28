'use client';

import { useEffect, useState } from 'react';
import { api, type ExerciseRecord } from '../../lib/api';
import { titleCase } from '../../lib/titleCase';
import videoFallbacks from '../../lib/exerciseVideoFallbacks.json';
import gifFallbacks from '../../lib/exerciseGifFallbacks.json';
import { lookupExercise } from '../../lib/exerciseLookup';
import { cachedExercise } from '../../lib/exerciseCatalogDb';
import ExerciseCredit from '../../components/ExerciseCredit';
import Sheet from '../../components/Sheet';
import { Icon } from '../Home/icons';
import './library.css';
import { muscleLabel } from './programModel';

type Fallback = { url: string; sourceName: string; relation: string };
const videos = videoFallbacks as Record<string, Fallback>, gifs = gifFallbacks as Record<string, Fallback>;

/** Demonstration, target muscles and form cues for the exercise being logged. Opens over the workout without touching its drafts. */
export default function ExerciseGuide({ exerciseId, name, equipment, onClose }: { exerciseId: string; name: string; equipment: string; onClose: () => void }) {
  const [detail, setDetail] = useState<ExerciseRecord | null>(null);
  const [error, setError] = useState(false);
  /** Nothing in the library is like it. */
  const [missing, setMissing] = useState(false);
  const [retry, setRetry] = useState(0);
  const [failed, setFailed] = useState<string[]>([]);
  // A GIF cannot be paused, so people who asked for less motion start it themselves.
  const [play, setPlay] = useState(() => !window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    let active = true;
    setError(false); setMissing(false); setFailed([]);
    lookupExercise({ exerciseId, name, equipment }, id => api.getExercise(id).catch(async failure => { const saved = await cachedExercise(id).catch(() => null); if (saved) return saved; throw failure; }))
      .then(row => { if (active) { setDetail(row); setMissing(!row); } }).catch(() => { if (active) setError(true); });
    return () => { active = false; };
  }, [exerciseId, name, equipment, retry]);

  const sources = [
    detail?.gifUrl && { kind: 'image', url: detail.gifUrl, note: detail.demoNote ? `${detail.demoNote}.` : '' },
    videos[exerciseId] && { kind: 'video', url: videos[exerciseId].url, note: noteFor(videos[exerciseId]) },
    gifs[exerciseId] && { kind: 'image', url: gifs[exerciseId].url, note: noteFor(gifs[exerciseId]) },
  ].filter((source): source is { kind: string; url: string; note: string } => Boolean(source));
  const source = sources.find(item => !failed.includes(item.url));
  const muscles = detail?.targetMuscles?.length ? detail.targetMuscles : detail?.targetMuscle ? [detail.targetMuscle] : [];
  const fail = (url: string) => setFailed(current => [...current, url]);

  return <Sheet title={titleCase(name)} onClose={onClose} description={[equipment && titleCase(equipment), muscles.join(', ') && `Targets ${[...new Set(muscles.map(muscleLabel))].join(', ')}`].filter(Boolean).join(' · ') || undefined}>
    <div className="lx-detail">
      <div className="lx-guide-media">
        {!detail && !error && !missing ? <p role="status">Loading demonstration…</p>
          : source?.kind === 'video' ? <video key={source.url} controls playsInline preload="metadata" aria-label={`Demonstration of ${titleCase(name)}`} src={source.url} onError={() => fail(source.url)}/>
          : source && play ? <img key={source.url} src={source.url} alt={`Demonstration of ${titleCase(name)}`} onError={() => fail(source.url)}/>
          : source ? <button type="button" className="pq-button" onClick={() => setPlay(true)}><Icon name="play" size={16}/>Play demonstration</button>
          : <p>{error || sources.length ? 'The demonstration could not load.' : 'No demonstration is available for this exercise.'}</p>}
      </div>
      {source?.note && <p className="lx-note">{source.note}</p>}
      {(error || (sources.length > 0 && !source)) && <button type="button" className="pq-button" onClick={() => setRetry(value => value + 1)}>Try again</button>}
      {detail && <section className="lx-steps"><h3>How to do it</h3>{detail.instructions?.length ? <ol>{detail.instructions.map((step, index) => <li key={index}><span aria-hidden="true">{index + 1}</span><p>{step.replace(/^Step\s*\d+\s*[:.\-]?\s*/i, '')}</p></li>)}</ol> : <p>No instructions are available for this exercise.</p>}</section>}
      {!!detail?.checks?.length && <section className="lx-cues"><h3>Form cues</h3><ul>{detail.checks.map((cue, index) => <li key={index}><Icon name="check" size={18}/>{cue}</li>)}</ul></section>}
      {detail && <ExerciseCredit/>}
    </div>
  </Sheet>;
}

function noteFor(item: Fallback) {
  return `${item.relation === 'related' ? 'Related variation shown' : item.relation === 'equivalent' ? 'Similar movement shown' : 'Movement shown'}: ${item.sourceName}.`;
}
