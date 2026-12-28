'use client';
import { useEffect, useRef, useState } from 'react';
import { Icon } from '../sections/Home/icons';
import '../sections/Coach/library.css';

/** A still first frame, so a page of GIFs does not animate at once. */
export default function ExerciseThumb({ url, className }: { url?: string; className?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [state, setState] = useState<'wait' | 'ready' | 'failed'>('wait');
  useEffect(() => setState('wait'), [url]);
  return <span className={`lx-thumb${className ? ` ${className}` : ''}`} aria-hidden="true">
    <Icon name="library-dumbbells" size={24}/>
    {url && state !== 'failed' && <>
      <canvas ref={canvas} hidden={state !== 'ready'}/>
      {state === 'wait' && <img src={url} alt="" loading="lazy" decoding="async" onError={() => setState('failed')} onLoad={event => {
        const image = event.currentTarget, target = canvas.current;
        if (!target || !image.naturalWidth) return;
        target.width = image.naturalWidth; target.height = image.naturalHeight;
        target.getContext('2d')?.drawImage(image, 0, 0);
        setState('ready');
      }}/>}
    </>}
  </span>;
}
