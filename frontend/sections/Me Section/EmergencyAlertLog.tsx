'use client';

import { useEffect, useState } from 'react';
import { api, type AdminAlertRow } from '../../lib/api';
import { alertLogBadge } from '../../lib/inactivityConstants.mjs';
import PageBar from '../../components/PageBar';

type Range = 7 | 30 | 90;

export default function EmergencyAlertLog({ onBack }: { onBack: () => void }) {
  const [range, setRange] = useState<Range>(30);
  const [rows, setRows] = useState<AdminAlertRow[] | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    api.getAdminAlerts(range)
      .then(data => { if (active) setRows(data); })
      .catch(err => { if (active) setError(err instanceof Error ? err.message : 'Could not load alerts.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [range]);

  return (
    <section className="k-screen" aria-label="Emergency alert log">
      <div className="k-scroll"><div className="k-page">
        <PageBar title="Emergency alert log" backLabel="Back to account settings" onBack={onBack}/>
        <p className="k-note">Admin view</p>
        <div><div className="k-seg" role="group" aria-label="Date range">
          {([7, 30, 90] as const).map(value => (
            <button type="button" key={value} aria-pressed={range === value} onClick={() => setRange(value)}>{value} days</button>
          ))}
        </div></div>
        {loading && <p className="k-note" role="status">Loading alerts...</p>}
        {error && <p className="k-error" role="alert">{error}</p>}
        {!loading && !error && rows?.length === 0 && <p className="k-empty">No emergency alerts in this range.</p>}
        {!loading && !error && rows && rows.length > 0 && (
          <ul className="k-group">
            {rows.map(row => (
              <li key={row.id} className="k-row">
                <span className="k-grow">
                  <strong>{new Date(row.occurredAt).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</strong>
                  <small>{row.userName} · {row.exerciseId ?? 'Workout'} · {row.locationShared ? 'location shared' : 'no location'}</small>
                </span>
                <span className={`k-end alarm-badge ${row.status}`}>{alertLogBadge(row)}</span>
              </li>
            ))}
          </ul>
        )}
      </div></div>
    </section>
  );
}
