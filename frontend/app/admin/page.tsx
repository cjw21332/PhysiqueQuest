'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { api, type AdminAnalyticsRecord } from '../../lib/api';
import { MultiLine } from '../../components/Charts';
import { Card, Icon, PageHeader, Segmented, Stat, Stars, State, formatDate, platformName, useAdminData } from './ui';

// Old dashboard links used ?view=; send them to the matching page.
const legacyViews: Record<string, string> = { users: '/admin/users', feedback: '/admin/feedback', exercises: '/admin/exercises', foods: '/admin/food', pose: '/admin/pose-tracker', audit: '/admin/audit' };
const series = [['activeUsers', 'Active members', 'accent'], ['newUsers', 'New members', 'amber'], ['workouts', 'Workouts', 'cyan']] as const;

export default function Overview() {
  const router = useRouter();
  const [days, setDays] = useState<'7' | '30' | '90'>('30');
  const { data, error, loading, reload } = useAdminData(() => api.getAdminAnalytics(Number(days) as 7 | 30 | 90), [days]);
  // What needs the admin does not depend on the period chosen for the figures.
  const recent = useAdminData(() => api.getAdminAnalytics(90), []);
  const early = useAdminData(() => api.getAdminEarlyAccess(1, { status: 'waiting' }), []);
  useEffect(() => { const view = new URLSearchParams(window.location.search).get('view'); if (view && legacyViews[view]) router.replace(legacyViews[view]); }, [router]);
  const feedback = data?.appFeedback;
  const alerts = data?.emergencyEvents, danger = recent.data?.emergencyEvents;
  const people = early.data?.counts;
  const many = (n: number, one: string, more: string) => n === 1 ? one : more;
  const waiting = people ? people.waiting ?? people.all - people.invited : 0, unsent = people?.failed ?? 0, reports = recent.data?.appFeedback?.pending ?? 0, unsafe = danger ? danger.failed + danger.pending : 0;
  // Safety first, then people who are waiting for an answer.
  const todo = ([[unsafe, many(unsafe, 'safety alert not delivered', 'safety alerts not delivered'), '/admin/audit#alerts'], [waiting, many(waiting, 'person waiting for an invite', 'people waiting for an invite'), '/admin/early-access'], [unsent, many(unsent, 'invite email not sent', 'invite emails not sent'), '/admin/early-access'], [reports, many(reports, 'open feedback report', 'open feedback reports'), '/admin/feedback']] as [number, string, string][]).filter(([count]) => count > 0);
  const settled = Boolean(recent.data || recent.error) && Boolean(early.data || early.error), blind = [early.error && 'early access', recent.error && 'safety alerts and feedback'].filter(Boolean).join(', '); 

  return <main className="adm-page">
    <PageHeader title="Overview">
      <button type="button" className="adm-btn" onClick={() => { reload(); early.reload(); recent.reload(); }} disabled={loading}><Icon name="refresh" size={16} />Refresh</button>
    </PageHeader>
    <State loading={loading && !data} error={error} onRetry={reload}>
      {data && <>
        {settled && (todo.length ? <nav className="adm-todo" aria-label="Needs you">{todo.map(([count, text, href], index) => <Link key={text} href={href} className={index ? '' : 'is-first'}><strong>{count}</strong><span>{text}</span></Link>)}</nav>
          : !blind && <p className="adm-clear"><Icon name="check" />Nothing from the last 90 days needs you.</p>)}
        {blind && <p role="alert" className="adm-form-error"><Icon name="alert" size={16} />Could not check: {blind}. Something that needs you may be missing here.</p>}

        <Card title="Community" action={<Segmented label="Period" value={days} onChange={setDays} options={[['7', '7 days'], ['30', '30 days'], ['90', '90 days']]} />}>
          <div className="adm-stats adm-stats-4" style={{ marginBottom: 26 }}>
            <Stat label="Members" value={data.usersTotal.toLocaleString()} note="All active accounts" />
            <Stat label="New" value={(data.newUsers ?? 0).toLocaleString()} note={`Joined in ${days} days`} />
            <Stat label="Active" value={data.activeUsers?.toLocaleString() ?? '—'} note={`Signed in during ${days} days`} />
            <Stat label="Workouts" value={data.completedSessions.toLocaleString()} note={`Finished in ${days} days`} />
          </div>
          {data.trend?.length ? <><TrendChart trend={data.trend} /><ul className="adm-legend" style={{ marginTop: 14 }}>{series.map(([key, label, tone]) => <li key={key}><i className={`tone-${tone}`} />{label}</li>)}</ul></> : <div className="adm-state">No daily figures yet.</div>}
        </Card>

        <div className="adm-grid adm-grid-main">
          <Card title="Latest feedback" className="adm-span-2" action={<Link className="adm-link" href="/admin/feedback">Open all feedback</Link>}>
            {feedback?.recent.length ? <ul className="adm-feed">
              {feedback.recent.slice(0, 5).map((row, index) => <li key={index}>
                <span className={`adm-chip cat-${row.category}`}>{row.category}</span>
                <p>{row.message}</p>
                <span className="adm-feed-meta"><Stars value={row.rating}/><span>{platformName(row.platform)}</span><span>{formatDate(row.createdAt)}</span></span>
              </li>)}
            </ul> : <div className="adm-state">No feedback in this period.</div>}
          </Card>
          <Card title="Members who come back">
            <Retention values={data.weeklyRetention} />
            <p className="adm-footnote">Of the people active in one week, the share who signed in again the week after.</p>
          </Card>
        </div>
        <p className="adm-footnote">{alerts ? `${alerts.delivered} of ${alerts.total} safety alerts delivered in this period. ` : ''}Offline use counts once it syncs. Days use UTC. Updated {formatDate(data.generatedAt, true)}.</p>
      </>}
    </State>
  </main>;
}

function TrendChart({ trend }: { trend: NonNullable<AdminAnalyticsRecord['trend']> }) {
  const tones = { accent: 'var(--green)', cyan: 'var(--cyan)', amber: '#c58a1c' };
  return <MultiLine ticks={trend.map(day => new Date(`${day.date}T00:00:00Z`).toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' }))} series={series.map(([key, label, tone]) => ({ label, color: tones[tone], values: trend.map(day => day[key]) }))}/>;
}

function Retention({ values }: { values: number[] | null }) {
  if (!values?.length) return <div className="adm-state">Needs two weeks of sign-ins. Choose 30 or 90 days.</div>;
  return <div className="adm-retention" role="img" aria-label={`Weekly return rates: ${values.map(v => `${v}%`).join(', ')}`}>
    {values.map((value, index) => <div key={index} className="adm-retention-col"><span className="adm-retention-value">{value}%</span><span className="adm-retention-bar"><span style={{ height: `${Math.max(2, value)}%` }} /></span><span className="adm-retention-label">Week {index + 2}</span></div>)}
  </div>;
}
