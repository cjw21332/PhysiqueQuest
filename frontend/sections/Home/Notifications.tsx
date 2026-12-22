'use client';

import { useEffect, useRef, useState } from 'react';
import { api } from '../../lib/api';
import { useNotifications } from '../../hooks/useNotifications';
import { Icon } from './icons';
import DeleteConfirmation from '../../components/DeleteConfirmation';
import PageBar from '../../components/PageBar';

const dayLabel = (createdAt?: string) => {
  const date = new Date(createdAt ?? '');
  if (Number.isNaN(date.getTime())) return 'Earlier';
  const yesterday = new Date(); yesterday.setDate(yesterday.getDate() - 1);
  if (date.toDateString() === new Date().toDateString()) return 'Today';
  if (date.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
};

export default function Notifications({ onBack }: { onBack: () => void }) {
  const { items, reminder, loading, error, refresh, markRead, markAllRead, clearNotifications } = useNotifications();
  const [pushMessage, setPushMessage] = useState('');
  const [reminderMessage, setReminderMessage] = useState('');
  const [native, setNative] = useState(false);
  const [busy, setBusy] = useState(false);
  const pushTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [reminderTime, setReminderTime] = useState('20:00');
  const [reminderBusy, setReminderBusy] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [clearMessage, setClearMessage] = useState('');
  const [clearSelection, setClearSelection] = useState<{ ids: string[]; hasMore: boolean; pinned: boolean } | null>(null);
  const [clearFailed, setClearFailed] = useState(false);
  useEffect(() => { if (reminder) setReminderTime(`${String(reminder.hour).padStart(2, '0')}:${String(reminder.minute).padStart(2, '0')}`); }, [reminder?.hour, reminder?.minute]);
  useEffect(() => {
    setNative(!!(window as unknown as { ReactNativeWebView?: unknown }).ReactNativeWebView);
    return () => { if (pushTimeout.current) clearTimeout(pushTimeout.current); };
  }, []);
  useEffect(() => {
    const handle = (event: Event) => {
      if (pushTimeout.current) clearTimeout(pushTimeout.current);
      pushTimeout.current = null;
      const detail = (event as CustomEvent<{ token?: string; error?: string }>).detail;
      if (!detail?.token) { setPushMessage(detail?.error || 'Could not enable phone notifications.'); setBusy(false); return; }
      let id: string;
      try {
        const bytes = crypto.getRandomValues(new Uint8Array(16));
        id = localStorage.getItem('physiquequest-push-device') || Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
        localStorage.setItem('physiquequest-push-device', id);
      } catch { setPushMessage('Device storage is unavailable. Enable storage and try again.'); setBusy(false); return; }
      void api.registerPushDevice(id, detail.token).then(result => {
        setPushMessage(result.mode === 'expo' ? 'Phone notifications enabled.' : 'Device registered, but push delivery is not enabled on the server.');
      }).catch(err => setPushMessage(err instanceof Error ? err.message : 'Could not register this phone.')).finally(() => setBusy(false));
    };
    window.addEventListener('physiquequest-push-registration', handle);
    return () => window.removeEventListener('physiquequest-push-registration', handle);
  }, []);
  const enablePush = () => {
    const bridge = (window as unknown as { ReactNativeWebView?: { postMessage(message: string): void } }).ReactNativeWebView;
    if (!bridge) { setPushMessage('Open PhysiqueQuest on your phone to enable phone notifications.'); return; }
    setBusy(true); setPushMessage('');
    pushTimeout.current = setTimeout(() => { setBusy(false); setPushMessage('Phone notifications did not respond. Please try again.'); }, 30000);
    try { bridge.postMessage(JSON.stringify({ type: 'request-push-permission' })); }
    catch { if (pushTimeout.current) clearTimeout(pushTimeout.current); pushTimeout.current = null; setBusy(false); setPushMessage('Could not contact your phone. Please try again.'); }
  };
  const unread = items.filter(item => item.unread).length;
  const saveReminder = async (enabled: boolean) => {
    const [hour, minute] = reminderTime.split(':').map(Number);
    if (enabled && (!/^\d{2}:\d{2}$/.test(reminderTime) || hour > 23 || minute > 59)) { setReminderMessage('Choose a reminder time.'); return; }
    const savedHour = enabled ? hour : reminder?.hour ?? 20;
    const savedMinute = enabled ? minute : reminder?.minute ?? 0;
    setReminderBusy(true); setReminderMessage('');
    try { await api.setNotificationReminder({ enabled, hour: savedHour, minute: savedMinute, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone }); await refresh(); setReminderMessage(enabled ? 'Daily reminder saved.' : 'Daily reminder turned off.'); }
    catch (err) { setReminderMessage(err instanceof Error ? err.message : 'Could not save reminder.'); }
    finally { setReminderBusy(false); }
  };
  const sorted = [...items].reverse();
  const safety = sorted.find(item => item.icon === 'shield' || /(safety|emergency alert)/i.test(item.title));
  const remaining = sorted.filter(item => item.id !== safety?.id);
  const days: { label: string; rows: typeof remaining }[] = [];
  for (const item of remaining) {
    const label = dayLabel(item.createdAt);
    const day = days.find(entry => entry.label === label);
    if (day) day.rows.push(item); else days.push({ label, rows: [item] });
  }
  const clearRecent = async () => {
    if (!clearSelection || clearing) return;
    setClearing(true); setClearMessage(''); setClearFailed(false);
    try {
      if (await clearNotifications(clearSelection.ids)) {
        setClearMessage(clearSelection.hasMore ? 'Notifications cleared. More notifications are available to clear.' : 'Notifications cleared.');
        setClearSelection(null);
      } else setClearFailed(true);
    }
    finally { setClearing(false); }
  };
  return <div className="k-page">
    <PageBar title="Notifications" onBack={onBack} backLabel="Back to Home"/>
    {items.length > 0 && <div className="jn-toolbar" aria-label="Notification actions">
      <span className="jn-muted">{unread ? `${unread} unread` : 'All caught up'}</span>
      {unread > 0 && <button type="button" className="k-text" disabled={clearing} onClick={() => void markAllRead()}>Mark all read</button>}
      {remaining.length > 0 && <button type="button" className="k-text is-danger" disabled={clearing} onClick={() => { setClearFailed(false); setClearSelection({ ids: remaining.slice(0, 1000).map(item => item.id), hasMore: remaining.length > 1000, pinned: Boolean(safety) }); }}>Clear notifications</button>}
    </div>}
    {clearMessage && <p role="status" className="k-notice">{clearMessage}</p>}
    {clearSelection && <DeleteConfirmation title="Clear notifications?" description={`Remove ${clearSelection.ids.length} notification${clearSelection.ids.length === 1 ? '' : 's'}?${clearSelection.pinned ? ' Your pinned safety notice will stay.' : ''}`} confirmLabel="Clear notifications" busyLabel="Clearing…" busy={clearing} error={clearFailed ? 'Could not clear notifications. Please try again.' : undefined} onCancel={() => setClearSelection(null)} onConfirm={() => void clearRecent()}/>}
    {error && !clearFailed && <div role="alert" className="k-notice is-danger"><p>{error}</p><button type="button" className="k-text" onClick={() => void refresh()}>Try again</button></div>}
    {clearFailed && !clearSelection && <p role="alert" className="k-notice is-danger">Could not clear notifications. Please try again.</p>}
    {loading && !items.length ? <p role="status" className="k-note">Loading notifications…</p> : !items.length && !error ? <p className="k-empty"><strong>You’re all caught up</strong></p> : <>
      {safety && <section className="k-group is-pad jn-safety" aria-label="Pinned safety notice">
        <Icon name="shield" size={22}/>
        <div className="jn-grow"><span className="jn-safety-label">Safety notice · pinned</span><strong>{safety.title}</strong><p>{safety.body}</p><span className="jn-muted">{safety.createdAt ? new Date(safety.createdAt).toLocaleDateString() : safety.time}</span>{safety.unread && <button type="button" className="k-text" onClick={() => void markRead(safety.id)}>Mark as read</button>}</div>
      </section>}
      {remaining.length > 0 && <section className="k-block" aria-label="Your notifications"><div className="k-head"><h3>Recent activity</h3></div>{days.map(day => <div key={day.label} className="jn-note-day"><h4 className="jn-muted">{day.label}</h4><div className="k-group">{day.rows.map(item => <button type="button" className={`k-row jn-note${item.unread ? ' is-unread' : ''}`} key={item.id} onClick={() => { if (item.unread) void markRead(item.id); }} aria-label={`${item.title}, ${item.body}${item.unread ? ', unread, mark as read' : ''}`}><Icon name={item.icon} size={20}/><span className="k-grow"><strong>{item.title}</strong><small>{item.body}</small><small>{item.createdAt ? new Date(item.createdAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : item.time}</small></span>{item.unread && <span className="notification-unread-label jn-new">New</span>}</button>)}</div></div>)}</section>}
    </>}
    <section className="k-block" aria-labelledby="notification-settings-title">
      <div className="k-head"><h3 id="notification-settings-title">Daily check-in</h3><span>{reminder?.enabled ? 'On' : 'Off'}</span></div>
      <div className="k-group is-pad jn-form">
        <label htmlFor="reminder-time" className="k-label">Reminder time</label>
        <input id="reminder-time" className="k-input" type="time" value={reminderTime} onChange={event => setReminderTime(event.target.value)} disabled={reminderBusy}/>
        <button type="button" className="pq-button is-primary" disabled={reminderBusy} onClick={() => void saveReminder(true)}>{reminderBusy ? 'Saving…' : reminder?.enabled ? 'Update reminder' : 'Save reminder'}</button>
        <p className="k-note">Times use your device’s time zone{reminder?.enabled && reminder.timezone ? ` · ${reminder.timezone}` : ''}.</p>
        {reminder?.enabled && <button type="button" className="pq-button" disabled={reminderBusy} onClick={() => void saveReminder(false)}>Turn off</button>}
        {reminderMessage && <p role="status" className="k-notice">{reminderMessage}</p>}
      </div>
      <div className="k-group is-pad jn-form">
        <div><strong>Phone notifications</strong>{!native && <p className="jn-muted">Open the PhysiqueQuest phone app to enable alerts on your device.</p>}</div>
        {pushMessage && <p role="status" className="k-notice">{pushMessage}</p>}
        {native && <button type="button" className="pq-button" disabled={busy} onClick={enablePush}>{busy ? 'Enabling…' : 'Enable alerts'}</button>}
      </div>
    </section>
  </div>;
}
