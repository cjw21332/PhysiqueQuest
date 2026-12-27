'use client';
import Sheet from '../../components/Sheet';
import { SORE_AREAS, type SoreArea, type SoreReport } from '../../lib/soreAreas';
import { titleCase } from '../../lib/titleCase';
import { Icon } from '../Home/icons';

const named = (report: SoreReport) => report.area !== 'Somewhere else';
export const fineLabel = (report: SoreReport) => `${named(report) ? report.area : titleCase(report.exercise)} is fine now`;
export function soreText(report: SoreReport, exercise: string) {
  const day = new Date(report.at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  return report.exercise === exercise ? `${named(report) ? `Your ${report.area.toLowerCase()}` : 'This'} hurt on this exercise on ${day}. Swap it, or tell us when it is fine.`
    : `You said your ${report.area.toLowerCase()} hurt on ${day}. This exercise may load it.`;
}

/** Stop first, then say where: the answer is kept as soon as an area is tapped. */
export default function PainSheet({ exercise, reports, busy, paused, finished, error, onReport, onUndo, onSwap, onSkip, onClose }: {
  exercise: string; reports: SoreReport[]; busy: boolean; paused: boolean; /** Every set is already saved. */ finished: boolean; error: string;
  onReport: (exercise: string, area: SoreArea) => void; onUndo: (exercise: string) => void; onSwap: () => void; onSkip: () => void; onClose: () => void;
}) {
  const area = reports.find(row => row.exercise === exercise)?.area;
  return <Sheet title="Stop. Where does it hurt?" description={`Do not finish the set of ${titleCase(exercise)}.`} busy={busy} onClose={onClose} footer={<>
    <button type="button" className="pq-button is-primary" disabled={busy || paused || !area} onClick={onSwap}>Swap exercise</button>
    <button type="button" className="pq-button" disabled={busy || paused || !area || finished} onClick={onSkip}>{busy ? 'Saving…' : 'Skip exercise'}</button>
  </>}>
    <p className="wo-alert is-error"><Icon name="warning" size={18}/>Chest pain, dizziness or trouble breathing? End the workout and get medical help now.</p>
    <div className="wo-areas" role="group" aria-label="Where does it hurt?">{[...SORE_AREAS, 'Somewhere else' as const].map(item => <button type="button" key={item} className="k-chip" aria-pressed={area === item} disabled={busy} onClick={() => area === item ? onUndo(exercise) : onReport(exercise, item)}>{item}</button>)}</div>
    {area && <p className="wo-tip" role="status">{area === 'Somewhere else' ? 'Noted on this phone. This exercise stays out of your swap list until you say it is fine.' : `Noted on this phone. Exercises that may load your ${area.toLowerCase()} stay out of your swap list until you say it is fine.`}</p>}
    {paused && <p className="wo-alert">Resume the workout to swap or skip.</p>}
    {error && <p className="wo-alert is-error" role="alert"><Icon name="warning" size={18}/>{error}</p>}
    <p className="wo-tip">This is not medical advice. See a health professional if the pain is sharp, severe, lasts or comes back.</p>
  </Sheet>;
}
