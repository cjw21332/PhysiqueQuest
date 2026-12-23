'use client';
import { useEffect, useRef, useState } from 'react';
import { api, ApiRequestError } from '../../../lib/api';
import { Card, Confirm, Drawer, Icon, PageHeader, Pagination, SearchBox, State, errorText, formatDate, since, useAdminData } from '../ui';

type Data = Awaited<ReturnType<typeof api.getAdminEarlyAccess>>;
type Row = Data['items'][number];
type Filter = '' | 'waiting' | 'unused' | 'joined' | 'off' | 'failed';

const nameOf = (row: Row) => `${row.firstName} ${row.lastName}`;
const stageOf = (row: Row) => row.stage ?? (row.registered ? row.accountActive === false ? 'off' : 'joined' : row.status === 'invited' ? 'invited' : 'waiting');
const steps: [Exclude<Filter, '' | 'failed'>, string, string][] = [['waiting', 'Waiting', 'Not invited yet'], ['unused', 'Invited', 'No account yet'], ['joined', 'In the app', 'Account created'], ['off', 'Turned off', 'Access removed']];
const nobody: Record<Filter, string> = {
  '': 'No sign-ups yet. People who fill in the form on the early access site appear here.', waiting: 'Nobody is waiting. New sign-ups appear here.', unused: 'Everyone you invited has created an account.',
  joined: 'Nobody has created an account yet.', off: 'Nobody has had their access turned off.', failed: 'Every invite email was sent.',
};
/** Invites go out one at a time with a short gap, so the mail service accepts them all. */
const GAP = 1200;

export default function EarlyAccess() {
  const [page, setPage] = useState(1);
  const [filter, setFilter] = useState<Filter>('waiting');
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<Map<string, Row>>(new Map());
  const [openRow, setOpenRow] = useState<Row | null>(null);
  const [asking, setAsking] = useState<{ kind: 'invite' } | { kind: 'remove'; row: Row } | null>(null);
  const [busy, setBusy] = useState('');
  const [sending, setSending] = useState<{ done: number; total: number; name: string } | null>(null);
  const [problem, setProblem] = useState('');
  const [notice, setNotice] = useState('');
  const stop = useRef(false);
  useEffect(() => { const timer = window.setTimeout(() => setQuery(search.trim()), 300); return () => window.clearTimeout(timer); }, [search]);
  useEffect(() => { setPage(1); setPicked(new Map()); }, [filter, query]);
  useEffect(() => () => { stop.current = true; }, []);
  // A search looks through everyone, wherever they are on the way in.
  const { data, error, loading, reload } = useAdminData(() => api.getAdminEarlyAccess(page, { status: query ? '' : filter, search: query }), [page, filter, query]);

  const counts = data && { all: data.counts.all, waiting: data.counts.waiting ?? data.counts.all - data.counts.invited, unused: data.counts.unused ?? data.counts.invited, joined: data.counts.joined ?? 0, off: data.counts.off ?? 0, failed: data.counts.failed ?? 0 };
  const waiting = data?.items.filter(row => stageOf(row) === 'waiting') ?? [];
  const everyone = waiting.length > 0 && waiting.every(row => picked.has(row._id));
  const pick = (rows: Row[], on: boolean) => setPicked(current => { const next = new Map(current); rows.forEach(row => { if (on) next.set(row._id, row); else next.delete(row._id); }); return next; });
  const say = (good: string, bad = '') => { setNotice(good); setProblem(bad); };

  async function invite(row: Row) {
    setBusy(row._id); say('');
    try {
      const result = await api.updateAdminEarlyAccess(row._id, 'invited');
      if (result.emailed) say(`Invite sent to ${row.email}.`); else say('', `${nameOf(row)} is invited, but the email could not be sent. Send it again from their row.`);
      setOpenRow(null); pick([row], false);
    } catch (e) { say('', errorText(e, 'The invite was not sent. Try again.')); }
    finally { setBusy(''); reload(); }
  }

  /** The page may be old: someone who has joined since must not lose their account through "Cancel invite". */
  async function askRemove(row: Row) {
    setBusy(row._id); say('');
    try {
      const fresh = (await api.getAdminEarlyAccess(1, { status: '', search: row.email })).items.find(item => item._id === row._id);
      if (!fresh) throw new Error('This sign-up no longer exists. Refresh the page.');
      setOpenRow(fresh); setAsking({ kind: 'remove', row: fresh });
    } catch (e) { setOpenRow(null); say('', errorText(e, 'Could not check this person. Try again.')); }
    finally { setBusy(''); }
  }

  async function remove(row: Row) {
    setBusy(row._id); say('');
    try {
      const result = await api.updateAdminEarlyAccess(row._id, 'pending');
      say(result.accountDeactivated ? `${nameOf(row)} is signed out and their account is turned off.` : `The invite for ${nameOf(row)} is cancelled. Their download link no longer works.`);
      setAsking(null); setOpenRow(null);
    } catch (e) { setAsking(null); say('', errorText(e, 'Nothing was changed. Try again.')); }
    finally { setBusy(''); reload(); }
  }

  async function inviteAll() {
    const people = [...picked.values()]; const missed: string[] = []; let sent = 0; let done = 0;
    stop.current = false; setAsking(null); say('');
    for (const row of people) {
      if (stop.current) break;
      setSending({ done, total: people.length, name: nameOf(row) });
      const begun = Date.now();
      try { const result = await api.updateAdminEarlyAccess(row._id, 'invited'); if (result.emailed) sent++; else missed.push(`${nameOf(row)} (invited, email not sent)`); pick([row], false); }
      catch (e) {
        missed.push(`${nameOf(row)} (${errorText(e, 'not invited')})`);
        // One person's request can be refused; signed out, offline or a failing server would fail for everybody after them too.
        if (!(e instanceof ApiRequestError && [400, 404, 409].includes(e.statusCode))) break;
      }
      done++;
      if (done < people.length) await new Promise(resolve => window.setTimeout(resolve, Math.max(0, GAP - (Date.now() - begun))));
    }
    setSending(null);
    say(sent ? `${sent} ${sent === 1 ? 'invite' : 'invites'} sent.${done < people.length ? ` Stopped with ${people.length - done} still to go.` : ''}` : '', missed.length ? `Needs another look: ${missed.join(', ')}.` : '');
    reload();
  }

  return <main className="adm-page">
    <PageHeader title="Early access" subtitle={data ? data.gateOn ? 'Only people you invite can create an account.' : 'The door is open: anyone can create an account without an invite.' : undefined}>
      <a className="adm-btn" href="https://physiquequest.vercel.app/#early-access" target="_blank" rel="noreferrer">Open the sign-up page</a>
      <button type="button" className="adm-btn" onClick={reload} disabled={loading || Boolean(sending)}><Icon name="refresh" size={16} />Refresh</button>
    </PageHeader>

    {counts && <section className="adm-way" aria-label="The way in">
      {counts.all > 0 && <div className="adm-way-bar" aria-hidden="true">{steps.map(([key]) => counts[key] > 0 && <span key={key} className={`way-${key}`} style={{ flexGrow: counts[key], flexBasis: 0 }} />)}</div>}
      <div className="adm-way-steps">{steps.map(([key, label, note]) => <button key={key} type="button" className={`way-${key}`} aria-pressed={!query && filter === key} disabled={Boolean(sending)} onClick={() => { setSearch(''); setQuery(''); setFilter(filter === key ? '' : key); }}>
        <b>{label}</b><strong>{counts[key].toLocaleString()}</strong><small>{note}</small>
      </button>)}</div>
    </section>}

    {counts && counts.failed > 0 && filter !== 'failed' && !sending && <div className="adm-warn"><Icon name="alert" />{counts.failed === 1 ? '1 invite email was not sent.' : `${counts.failed} invite emails were not sent.`}<button type="button" className="adm-btn" onClick={() => { setSearch(''); setQuery(''); setFilter('failed'); }}>Show {counts.failed === 1 ? 'who' : 'them'}</button></div>}
    {problem && <p role="alert" className="adm-form-error"><Icon name="alert" size={16} />{problem}</p>}
    {notice && <p role="status" className="adm-form-notice"><Icon name="check" size={16} />{notice}</p>}

    <div className="adm-early">
      <Card title={query ? 'Search results' : filter === 'failed' ? 'Email not sent' : steps.find(([key]) => key === filter)?.[1] ?? 'Everyone'} action={<SearchBox value={search} onChange={setSearch} label="Search everyone by name or email" placeholder="Search name or email" disabled={Boolean(sending)} />}>
        {sending && <div className="adm-sending" role="status"><span>Sending {sending.done + 1} of {sending.total}, to {sending.name}. Keep this page open.</span><progress max={sending.total} value={sending.done} /><button type="button" className="adm-link" onClick={() => { stop.current = true; }}>Stop after this one</button></div>}
        <State loading={loading && !data} error={error} onRetry={reload} empty={data && !data.items.length ? query ? `Nobody matches “${query}”.` : nobody[filter] : false}>
          {data && !sending && <>
            <div className="adm-table-wrap"><table className="adm-table">
              <thead><tr>
                {waiting.length > 0 && <th scope="col" className="adm-check"><input type="checkbox" checked={everyone} onChange={event => pick(waiting, event.target.checked)} aria-label="Select everyone waiting on this page" /></th>}
                <th scope="col">Person</th><th scope="col">Where they are</th><th scope="col">Signed up</th><th scope="col"><span className="adm-sr">Action</span></th>
              </tr></thead>
              <tbody>{data.items.map(row => { const stage = stageOf(row); return <tr key={row._id}>
                {waiting.length > 0 && <td className="adm-check">{stage === 'waiting' && <input type="checkbox" checked={picked.has(row._id)} onChange={event => pick([row], event.target.checked)} aria-label={`Select ${nameOf(row)}`} />}</td>}
                <td className="adm-cell-main"><span><button type="button" className="adm-person-open" onClick={() => setOpenRow(row)}>{nameOf(row)}</button><small>{row.email}</small></span></td>
                <td data-label="Where they are"><Where row={row} /></td>
                <td data-label="Signed up" className="adm-hide-phone">{formatDate(row.createdAt)}</td>
                <td className="adm-cell-end adm-cell-action">{stage === 'waiting' ? <button type="button" className="adm-btn adm-btn-primary" disabled={Boolean(busy)} onClick={() => void invite(row)} aria-label={`Invite ${nameOf(row)}`}>{busy === row._id ? 'Sending…' : 'Invite'}</button>
                  : stage === 'invited' && row.inviteEmail === 'failed' ? <button type="button" className="adm-btn adm-btn-primary" disabled={Boolean(busy)} onClick={() => void invite(row)} aria-label={`Send the email to ${nameOf(row)} again`}>{busy === row._id ? 'Sending…' : 'Send again'}</button>
                  : <button type="button" className="adm-btn" onClick={() => setOpenRow(row)} aria-label={`Details for ${nameOf(row)}`}>Details</button>}</td>
              </tr>; })}</tbody>
            </table></div>
            <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} />
          </>}
        </State>
        {picked.size > 0 && !sending && <div className="adm-select-bar" role="region" aria-label="Selected people"><span>{picked.size} selected</span><button type="button" className="adm-btn adm-btn-ghost" onClick={() => setPicked(new Map())}>Clear</button><button type="button" className="adm-btn adm-btn-primary" onClick={() => setAsking({ kind: 'invite' })}>Invite {picked.size} {picked.size === 1 ? 'person' : 'people'}</button></div>}
      </Card>
      {data?.signups && <SignUps days={data.signups} />}
    </div>

    {openRow && <Drawer title={`${nameOf(openRow)}, early access`} onClose={() => setOpenRow(null)}><Person row={openRow} busy={busy === openRow._id} onInvite={() => void invite(openRow)} onRemove={() => void askRemove(openRow)} /></Drawer>}
    {asking?.kind === 'invite' && <Confirm title={`Send ${picked.size} ${picked.size === 1 ? 'invite' : 'invites'}?`} action="Send now" onClose={() => setAsking(null)} onConfirm={() => void inviteAll()}>
      <p>Each person gets an email with their own download link, and can create an account right away.</p>
      <ul className="adm-names">{[...picked.values()].map(row => <li key={row._id}>{nameOf(row)}<small>{row.email}</small></li>)}</ul>
    </Confirm>}
    {asking?.kind === 'remove' && (stageOf(asking.row) === 'joined'
      ? <Confirm danger title={`Turn off ${asking.row.firstName}’s account?`} action="Turn off account" busy={Boolean(busy)} onClose={() => setAsking(null)} onConfirm={() => void remove(asking.row)}><p>They are signed out on every device and cannot sign in. Their data is kept, and inviting them again turns the account back on.</p></Confirm>
      : <Confirm danger title={`Cancel the invite for ${asking.row.firstName}?`} action="Cancel invite" busy={Boolean(busy)} onClose={() => setAsking(null)} onConfirm={() => void remove(asking.row)}><p>Their download link stops working and they go back to waiting. They are not told.</p></Confirm>)}
  </main>;
}

function Where({ row }: { row: Row }) {
  const stage = stageOf(row);
  if (stage === 'waiting') return <span className="adm-pill st-new">{since(row.createdAt) === 'today' ? 'Signed up today' : `Waiting ${since(row.createdAt)}`}</span>;
  if (stage === 'off') return <span className="adm-pill">Account turned off</span>;
  if (stage === 'joined') return <span><span className="adm-pill is-good">In the app</span><small>{row.lastSignIn ? `Last sign-in ${formatDate(row.lastSignIn)}` : 'No sign-in recorded'}</small></span>;
  return <span><span className={`adm-pill ${row.inviteEmail === 'failed' ? 'is-bad' : 'is-info'}`}>{row.inviteEmail === 'failed' ? 'Email not sent' : 'Invited'}</span>{row.invitedAt && <small>{formatDate(row.invitedAt)}</small>}</span>;
}

function Person({ row, busy, onInvite, onRemove }: { row: Row; busy: boolean; onInvite: () => void; onRemove: () => void }) {
  const stage = stageOf(row);
  const [copied, setCopied] = useState('');
  const copy = async () => { try { await navigator.clipboard.writeText(row.email); setCopied('Email copied'); } catch { setCopied('Copy did not work. Select the address instead.'); } };
  const invited = Boolean(row.invitedAt);
  return <>
    <div className="adm-profile-id"><div><h2>{nameOf(row)}</h2><p className="adm-sub">{row.email}</p></div><span><button type="button" className="adm-link" onClick={() => void copy()}>Copy email</button> <span role="status" className="adm-dim">{copied}</span></span></div>
    <ol className="adm-steps">
      <li className="is-done"><strong>Signed up</strong><span>{formatDate(row.createdAt, true)}</span></li>
      <li className={invited ? row.inviteEmail === 'failed' && !row.registered ? 'is-bad' : 'is-done' : ''}><strong>{invited ? row.inviteEmail === 'failed' && !row.registered ? 'Invited, but the email was not sent' : 'Invited' : 'Not invited yet'}</strong>{invited && <span>{formatDate(row.invitedAt, true)}</span>}</li>
      <li className={row.registered ? 'is-done' : ''}><strong>{row.registered ? 'Created an account' : 'No account yet'}</strong>{row.joinedAt && <span>{formatDate(row.joinedAt, true)}</span>}</li>
      {stage === 'off' ? <li className="is-bad"><strong>Account turned off</strong><span>They cannot sign in.</span></li>
        : row.registered && <li className={row.lastSignIn ? 'is-done' : ''}><strong>{row.lastSignIn ? 'Last sign-in' : 'No sign-in recorded'}</strong>{row.lastSignIn && <span>{formatDate(row.lastSignIn, true)}</span>}</li>}
    </ol>
    <div className="adm-drawer-actions">
      {stage === 'waiting' && <button type="button" className="adm-btn adm-btn-primary" disabled={busy} onClick={onInvite}>{busy ? 'Sending…' : 'Send invite'}</button>}
      {stage === 'invited' && <><button type="button" className="adm-btn adm-btn-primary" disabled={busy} onClick={onInvite}>{busy ? 'Sending…' : 'Send the email again'}</button><p className="adm-dim">The new email has a new download link. The old link stops working.</p></>}
      {stage === 'off' && <><button type="button" className="adm-btn adm-btn-primary" disabled={busy} onClick={onInvite}>{busy ? 'Sending…' : 'Invite again'}</button><p className="adm-dim">Sends a new invite. An account that was turned off from this page is turned back on.</p></>}
      {stage === 'invited' && <button type="button" className="adm-btn adm-btn-text-danger" disabled={busy} onClick={onRemove}>Cancel invite</button>}
      {stage === 'joined' && <button type="button" className="adm-btn adm-btn-text-danger" disabled={busy} onClick={onRemove}>Turn off account</button>}
    </div>
  </>;
}

function SignUps({ days }: { days: { date: string; count: number }[] }) {
  const most = Math.max(1, ...days.map(day => day.count)), total = days.reduce((sum, day) => sum + day.count, 0), week = days.slice(-7).reduce((sum, day) => sum + day.count, 0);
  const short = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' });
  return <Card title="New sign-ups">
    <div className="adm-stats" style={{ gridTemplateColumns: '1fr 1fr', marginBottom: 18 }}><div className="adm-stat"><strong className="adm-stat-value">{week}</strong><span className="adm-stat-note">Last 7 days</span></div><div className="adm-stat"><strong className="adm-stat-value">{total}</strong><span className="adm-stat-note">Last 30 days</span></div></div>
    <div className="adm-days" role="img" aria-label={`Sign-ups per day, last 30 days. ${days.filter(day => day.count).map(day => `${short(day.date)}: ${day.count}`).join(', ') || 'None'}.`}>{days.map(day => <span key={day.date} className={day.count ? '' : 'is-none'} title={`${short(day.date)}: ${day.count}`} style={{ height: day.count ? `${Math.max(10, day.count / most * 100)}%` : undefined }} />)}</div>
    <div className="adm-days-ends" aria-hidden="true"><span>{short(days[0].date)}</span><span>Today</span></div>
  </Card>;
}
