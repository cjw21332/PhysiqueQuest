import type { FormReport as Report } from '../../../shared/poseSessionSummary';
import { formLabel } from '../../lib/formHistory';

const SHOWN = 5;
/** "8 of 10 clean", then which reps need work. Clean means the camera saw no problem, not that there was none. */
export default function FormReport({ report }: { report: Report }) {
  const total = report.full + report.short, placed = report.flagged.filter(row => row.issues.includes('depth')).length;
  if (!total) return null;
  return <div className="wo-form">
    <p><b>{report.clean} of {total} clean.</b>{report.clean === total ? ' The camera saw nothing to fix.' : ''}</p>
    {report.flagged.length > 0 && <ul>{report.flagged.slice(0, SHOWN).map(row => <li key={row.rep}><b>Rep {row.rep}</b><span>{row.issues.map(formLabel).join(', ')}</span></li>)}</ul>}
    {report.flagged.length > SHOWN && <p>And {report.flagged.length - SHOWN} more.</p>}
    {report.short > placed && <p>{report.short - placed} {report.short - placed === 1 ? 'rep was' : 'reps were'} cut short.</p>}
  </div>;
}
