import { useEffect, useState } from 'react';
import { getApiBaseUrl } from '../lib/api';
import { getCurrentUser } from '../lib/auth';
import { SORE_AREAS, type SoreArea, type SoreReport } from '../lib/soreAreas';

const CHANGED = 'physiquequest-sore-updated';
const storageKey = () => `physiquequest-sore:${getApiBaseUrl()}:${getCurrentUser()?.id ?? 'signed-out'}`;
function read(): SoreReport[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(storageKey()) ?? '[]');
    return Array.isArray(value) ? value.filter((row): row is SoreReport => typeof row?.exercise === 'string' && typeof row.at === 'string' && [...SORE_AREAS, 'Somewhere else'].includes(row.area)) : [];
  } catch { return []; }
}

/** What hurt, and where, until the person says it is fine. shortcut: kept on this phone per account, move to the account when a second device needs it. */
export function useSoreReports() {
  const [reports, setReports] = useState(read);
  useEffect(() => {
    const refresh = () => setReports(read());
    window.addEventListener(CHANGED, refresh);
    return () => window.removeEventListener(CHANGED, refresh);
  }, []);
  const write = (next: SoreReport[]) => {
    setReports(next);
    try { localStorage.setItem(storageKey(), JSON.stringify(next.slice(-100))); window.dispatchEvent(new Event(CHANGED)); }
    catch { /* Device storage is off: it still applies until this screen closes. */ }
  };
  const undo = (exercise: string) => write(reports.filter(row => row.exercise !== exercise));
  return {
    reports, undo,
    report: (exercise: string, area: SoreArea) => write([...reports.filter(row => row.exercise !== exercise), { area, exercise, at: new Date().toISOString() }]),
    /** Fine again: every exercise reported for that area, or only this one when no area was named. */
    fine: (report: SoreReport) => write(reports.filter(row => report.area === 'Somewhere else' ? row.exercise !== report.exercise : row.area !== report.area)),
  };
}
