'use client';
import { useEffect, useState } from 'react';
import { api } from '../../../lib/api';
import { Card, Icon, PageHeader, Pagination, SearchBox, Segmented, Stat, State, errorText, formatDate, useAdminData } from '../ui';

type Filter = '' | 'pending' | 'invited';

export default function EarlyAccess() {
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState<Filter>('');
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState('');
  const [actionError, setActionError] = useState('');
  const [notice, setNotice] = useState('');
  useEffect(() => { const timer = window.setTimeout(() => setQuery(search.trim()), 300); return () => window.clearTimeout(timer); }, [search]);
  useEffect(() => setPage(1), [status, query]);
  const { data, error, loading, reload } = useAdminData(() => api.getAdminEarlyAccess(page, { status, search: query }), [page, status, query]);

  async function toggle(id: string, next: 'pending' | 'invited', hasAccount = false) {
    if (next === 'pending' && hasAccount && !window.confirm('Revoke this invite? Their account will be turned off and they will be signed out on every device. Inviting them again turns it back on.')) return;
    setBusy(id); setActionError(''); setNotice('');
    try {
      const result = await api.updateAdminEarlyAccess(id, next);
      if (next === 'invited') {
        if (result.emailed) setNotice('Invite saved and emailed.');
        else setActionError('Invite saved, but the email could not be sent. Use Resend email to try again.');
      } else setNotice(result.accountDeactivated ? 'Invite revoked. Their account is turned off and they were signed out.' : 'Invite revoked. Their download link no longer works.');
      reload();
    }
    catch (e) { setActionError(errorText(e, 'Could not update this sign-up.')); reload(); }
    finally { setBusy(''); }
  }

  return <main className="adm-page">
    <PageHeader eyebrow="Monitor" title="Early access" subtitle="People who signed up on the promo site. Only invited emails can create an account while early access is on.">
      <button type="button" className="adm-btn adm-btn-ghost" onClick={reload} disabled={loading}><Icon name="refresh" size={16} />Refresh</button>
    </PageHeader>

    {data && <div className="adm-stats adm-stats-3">
      <Stat label="Sign-ups" value={data.counts.all} note="From the promo site" />
      <Stat label="Invited" value={data.counts.invited} note="Can create an account" tone="accent" />
      <Stat label="Account creation" value={data.gateOn ? 'Invite only' : 'Open to all'} note={data.gateOn ? 'Set EARLY_ACCESS_GATE=off at launch' : 'EARLY_ACCESS_GATE is off'} tone={data.gateOn ? 'amber' : 'cyan'} />
    </div>}

    <Card title="Sign-ups" action={<SearchBox value={search} onChange={setSearch} label="Search sign-ups" placeholder="Search name or email" />}>
      <div className="adm-toolbar"><Segmented label="Status" value={status} onChange={setStatus} options={[['', 'All'], ['pending', 'Waiting'], ['invited', 'Invited']]} /></div>
      {actionError && <p role="alert" className="adm-form-error"><Icon name="alert" size={16} />{actionError}</p>}
      {notice && <p role="status" className="adm-dim">{notice}</p>}
      <State loading={loading && !data} error={error} onRetry={reload} empty={data && !data.items.length ? (query || status ? 'No sign-ups match these filters.' : 'No sign-ups yet.') : false}>
        {data && <>
          <div className="adm-table-wrap"><table className="adm-table">
            <thead><tr><th scope="col">Person</th><th scope="col">Status</th><th scope="col">Signed up</th><th scope="col">Account</th><th scope="col"><span className="adm-sr">Action</span></th></tr></thead>
            <tbody>{data.items.map(row => <tr key={row._id}>
              <td className="adm-cell-main"><span className="adm-person"><span><strong>{row.firstName} {row.lastName}</strong><small>{row.email}</small></span></span></td>
              <td data-label="Status"><span className={`adm-pill ${row.status === 'invited' ? 'is-good' : 'st-new'}`}>{row.status === 'invited' ? 'Invited' : 'Waiting'}</span>{row.invitedAt && <small className="adm-dim">{formatDate(row.invitedAt)}{row.inviteEmail === 'sent' ? ' · emailed' : row.inviteEmail === 'failed' ? ' · email failed' : ''}</small>}</td>
              <td data-label="Signed up">{formatDate(row.createdAt)}</td>
              <td data-label="Account">{!row.registered ? <span className="adm-dim">Not yet</span> : row.accountActive ? <span className="adm-pill is-info">Active</span> : <span className="adm-pill is-bad">Turned off</span>}</td>
              <td className="adm-cell-end adm-cell-action">{row.status === 'invited'
                ? <span className="adm-row-actions">{row.inviteEmail !== 'sent' && !row.registered && <button type="button" className="adm-btn adm-btn-primary" disabled={busy === row._id} onClick={() => toggle(row._id, 'invited')}>{busy === row._id ? 'Sending…' : 'Resend email'}</button>}<button type="button" className="adm-btn adm-btn-ghost" disabled={busy === row._id} onClick={() => toggle(row._id, 'pending', row.registered && row.accountActive === true)}>{busy === row._id ? 'Saving…' : 'Revoke invite'}</button></span>
                : <button type="button" className="adm-btn adm-btn-primary" disabled={busy === row._id} onClick={() => toggle(row._id, 'invited')}>{busy === row._id ? 'Sending…' : 'Invite'}</button>}</td>
            </tr>)}</tbody>
          </table></div>
          <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} />
        </>}
      </State>
    </Card>
  </main>;
}
