'use client';
import { useState, type PointerEvent } from 'react';
import badges from './badges.json';

/* eslint-disable @next/next/no-img-element */
/** Every badge in the app. Pick one to see it large and read what it takes. */
export default function Badges() {
  const [chosen, setChosen] = useState(badges.find(badge => badge.id === 'seven-suns') ?? badges[0]);
  const tilt = (event: PointerEvent<HTMLElement>) => {
    if (event.pointerType !== 'mouse') return;
    const box = event.currentTarget.getBoundingClientRect();
    event.currentTarget.style.setProperty('--x', String((event.clientX - box.left) / box.width - .5)); event.currentTarget.style.setProperty('--y', String((event.clientY - box.top) / box.height - .5));
  };
  const level = (event: PointerEvent<HTMLElement>) => { event.currentTarget.style.removeProperty('--x'); event.currentTarget.style.removeProperty('--y'); };
  return (
    <div className="cabinet">
      <figure onPointerMove={tilt} onPointerLeave={level}>
        <img key={chosen.id} src={`/badges/${chosen.id}.webp`} alt="" width={640} height={640} loading="lazy" />
        <figcaption aria-live="polite"><strong>{chosen.title}</strong><span>{chosen.feat}.</span><small>{chosen.tier}</small></figcaption>
      </figure>
      <div className="medals" role="group" aria-label="All badges">
        {badges.map(badge => (
          <button type="button" key={badge.id} aria-pressed={badge === chosen} aria-label={`${badge.title}, ${badge.tier}`} title={badge.title} onClick={() => setChosen(badge)}>
            <img src={`/badges/${badge.id}-s.webp`} alt="" width={88} height={88} loading="lazy" />
          </button>
        ))}
      </div>
    </div>
  );
}
