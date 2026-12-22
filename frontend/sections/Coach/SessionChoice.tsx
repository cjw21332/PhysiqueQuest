'use client';
import { Icon } from '../Home/icons';
import Sheet from '../../components/Sheet';
import { useBackendConnection } from '../../hooks/useBackendConnection';

export default function SessionChoice({ onClose, onChoose, onReviewVideo, busy, error }: { onClose: () => void; onChoose: () => void; onReviewVideo: () => void; busy: boolean; error?: string }) {
  // Video review uploads to the server, so it waits for a connection; manual logging works offline.
  const online = useBackendConnection();
  return <Sheet title="Choose how to train" busy={busy} onClose={onClose}>
    <button type="button" className="pq-action" disabled={busy} onClick={onChoose}><Icon name="edit" size={22}/><span className="k-grow">Log manually</span><Icon name="arrow" size={18}/></button>
    <button type="button" className="pq-action" disabled={busy || !online} onClick={onReviewVideo}><Icon name="upload" size={22}/><span className="k-grow">Review a video{!online && <small>Needs an internet connection.</small>}</span><Icon name="arrow" size={18}/></button>
    {busy && <p className="k-note" role="status">Starting your session…</p>}{error && <p className="k-error" role="alert">{error}</p>}
  </Sheet>;
}
