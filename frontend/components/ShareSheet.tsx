'use client';
import { useEffect, useState } from 'react';
import { Icon } from '../sections/Home/icons';
import { canvasToPng, exportImage } from '../lib/shareImage';
import { CARD_FORMATS, type CardFormat } from '../lib/shareCard';
import Sheet from './Sheet';

/** Shows the exact image in Story or Post size, then shares or saves it. */
export default function ShareSheet({ title, fileName, draw, onClose }: { title: string; fileName: string; draw: (format: CardFormat) => Promise<HTMLCanvasElement>; onClose: () => void }) {
  const [format, setFormat] = useState<CardFormat>('story');
  const [image, setImage] = useState<{ blob: Blob; url: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ error: boolean; text: string } | null>(null);
  const fail = (cause: unknown) => setStatus({ error: true, text: cause instanceof Error ? cause.message : 'Could not create the image. Please try again.' });
  useEffect(() => {
    let live = true, url = '';
    setImage(null); setStatus(null);
    draw(format).then(canvasToPng).then(blob => { if (!live) return; url = URL.createObjectURL(blob); setImage({ blob, url }); }).catch(cause => { if (live) fail(cause); });
    return () => { live = false; if (url) URL.revokeObjectURL(url); };
  // `draw` is a new function on each render; only the size changes the picture.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [format]);
  const send = async (action: 'share' | 'save') => {
    if (!image) return;
    setBusy(true); setStatus(null);
    try {
      const result = await exportImage(image.blob, `${fileName}-${format}.png`, action, title);
      setStatus({ error: false, text: result === 'downloaded' ? 'Your image is downloading.' : result === 'device' ? 'Saved to Pictures / PhysiqueQuest.' : 'Shared.' });
    } catch (cause) { if (!(cause instanceof DOMException && cause.name === 'AbortError')) fail(cause); } finally { setBusy(false); }
  };
  return <Sheet title={title} busy={busy} onClose={onClose} footer={<div className="k-pair">
    <button type="button" className="pq-button" disabled={busy || !image} onClick={() => void send('save')}><Icon name="download" size={18}/> Save</button>
    <button type="button" className="pq-button is-primary" disabled={busy || !image} onClick={() => void send('share')}><Icon name="share" size={18}/> Share</button>
  </div>}>
    <div className="share-stage">
      <div className="k-seg" role="group" aria-label="Image size">{(Object.keys(CARD_FORMATS) as CardFormat[]).map(key => <button type="button" key={key} aria-pressed={format === key} disabled={busy} onClick={() => setFormat(key)}>{CARD_FORMATS[key].label}</button>)}</div>
      <div className="share-preview" style={{ aspectRatio: `1080 / ${CARD_FORMATS[format].height}` }} role="status" aria-label={image ? 'Image ready' : 'Preparing image'}>{image && <img src={image.url} alt="Preview of the image to share"/>}</div>
      {status && <p className={status.error ? 'k-error' : 'k-note'} role={status.error ? 'alert' : 'status'}>{status.text}</p>}
    </div>
  </Sheet>;
}
