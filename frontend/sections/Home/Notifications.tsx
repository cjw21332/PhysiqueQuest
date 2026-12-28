'use client';

import { useEffect, useState } from 'react';
import { api } from '../../lib/api';
import { useNotifications } from '../../hooks/useNotifications';
import { Icon } from './icons';
import DeleteConfirmation from '../../components/DeleteConfirmation';
import PageBar from '../../components/PageBar';
import Switch from '../../components/Switch';
import { IconTile, type Tone } from '../../components/Tone';
import { enableAlerts, forgetPushDevice, noticeStatus, onPhone, tellPhone, useNoticeChoice, type NoticeStatus } from '../../lib/notices';

const dayLabel = (createdAt?: string) => {
  const date = new Date(createdAt ?? '');
  if (Number.isNaN(date.getTime())) return 'Earlier';
  const yesterday = new Date(); yesterday.setDate(yesterday.getDate() - 1);
  if (date.toDateString() === new Date().toDateString()) return 'Today';
  if (date.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
};

const toneOf = (icon: string): Tone => /trophy|medal|crown|star/.test(icon) ? 'violet' : /fire|meal|food|goal|target/.test(icon) ? 'amber' : /water/.test(icon) ? 'sky' : /shield|alert|warning|health/.test(icon) ? 'red' : 'green';

export default function Notifications({ onBack }: { onBack: () => void }) {
  const { items, reminder, loading, error, refresh, markRead, markAllRead, clearNotifications } = useNotifications();
  const [alerts, setAlerts] = useNoticeChoice('alerts');
  const [lock, setLock] = useNoticeChoice('lock-nutrition');
  const [status, setStatus] = useState<NoticeStatus | null>(null);
  const [alertMessage, setAlertMessage] = useState('');
  const [reminderMessage, setReminderMessage] = useState('');
  const [settings, setSettings] = useState(false);
  const [native, setNative] = useState(false);
  const [busy, setBusy] = useState(false);
  const [reminderTime, setReminderTime] = useState('20:00');
  const [reminderBusy, setReminderBusy] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [clearMessage, setClearMessage] = useState('');
  const [clearSelection, setClearSelection] = useState<{ ids: string[]; hasMore: boolean; pinned: boolean } | null>(null);
  const [clearFailed, setClearFailed] = useState(false);
  useEffect(() => { if (reminder) setReminderTime(`${String(reminder.hour).padStart(2, '0')}:${String(reminder.minute).padStart(2, '0')}`); }, [reminder?.hour, reminder?.minute]);
  // Permission can change in the phone's own settings, so look again whenever the app comes back.
  useEffect(() => {
    if (!onPhone()) return;
    setNative(true);
    const check = () => { if (document.visibilityState === 'visible') void noticeStatus().then(found => { if (found) setStatus(found); }); };
    check();
    document.addEventListener('visibilitychange', check);
    return () => document.removeEventListener('visibilitychange', check);
  }, []);
  const blocked = status?.granted === false && !status.canAsk;
  const alertsOn = alerts === 'on' && status?.granted === true;
  /** Turns alerts on, asking the phone if needed. Returns whether they are on. */
  const turnOnAlerts = async () => {
    setBusy(true); setAlertMessage('');
    const phone = await enableAlerts();
    setBusy(false);
    if (!phone) { setAlertMessage('Your phone did not answer. Please try again.'); return false; }
    setStatus(phone);
    if (!phone.granted) { if (phone.canAsk) setAlertMessage('Alerts stay off until you allow notifications.'); return false; }
    setAlerts('on');
    setAlertMessage(phone.serverSends ? 'Alerts are on.' : 'Alerts are on. Your daily check-in comes from this phone. Other alerts appear in this list.');
    return true;
  };
  const turnOffAlerts = () => { setAlerts('off'); setAlertMessage('Alerts are off.'); void forgetPushDevice(); };
  const showNutrition = async (on: boolean) => {
    if (!on) { setLock('off'); return; }
    setBusy(true); setAlertMessage('');
    const phone = await noticeStatus(true);
    setBusy(false);
    if (phone) setStatus(phone);
    if (phone?.granted) setLock('on'); else setAlertMessage(phone ? 'Allow notifications to show your nutrition on the lock screen.' : 'Your phone did not answer. Please try again.');
  };
  const unread = items.filter(item => item.unread).length;
  /** `alone` leaves alerts as they are; otherwise a saved reminder turns them on, because it needs them. */
  const saveReminder = async (enabled: boolean, alone = false) => {
    const [hour, minute] = reminderTime.split(':').map(Number);
    if (enabled && (!/^\d{2}:\d{2}$/.test(reminderTime) || hour > 23 || minute > 59)) { setReminderMessage('Choose a reminder time.'); return; }
    const savedHour = enabled ? hour : reminder?.hour ?? 20;
    const savedMinute = enabled ? minute : reminder?.minute ?? 0;
    setReminderBusy(true); setReminderMessage('');
    try {
      await api.setNotificationReminder({ enabled, hour: savedHour, minute: savedMinute, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone }); await refresh();
      const heard = !enabled || !native || alone || alertsOn || await turnOnAlerts();
      setReminderMessage(!enabled ? 'Daily reminder turned off.' : heard ? 'Daily reminder saved.' : 'Saved, but this phone cannot show it until notifications are allowed.');
    }
    catch (err) { setReminderMessage(err instanceof Error ? err.message : 'Could not save reminder.'); }
    finally { setReminderBusy(false); }
  };
  // Alerts with nothing to say look broken, so the first time also turns on the check-in at the time shown below.
  const enable = async () => {
    if (!await turnOnAlerts()) return;
    // Ask the server: a list that is still loading must not replace a time saved on another phone.
    const saved: { reminder?: object | null } | null = await api.getNotifications(true).catch(() => null);
    if (saved && !saved.reminder) await saveReminder(true, true);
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
  if (settings) return <div className="k-page">
    <PageBar title="Notification settings" onBack={() => setSettings(false)} backLabel="Back to Notifications"/>
    <section className="k-block" aria-labelledby="phone-alerts-title">
      <div className="k-head"><h2 id="phone-alerts-title">On this phone</h2></div>
      {!native ? <p className="k-note">Open the PhysiqueQuest phone app to get alerts and to see your nutrition on the lock screen.</p> : <div className="k-group">
        <div className="k-row"><span className="k-grow"><strong>{alertsOn ? 'Alerts are on' : 'Alerts'}</strong><small>{blocked ? 'Blocked in your phone settings.' : 'Daily check-in, finished workouts and safety notices.'}</small></span>
          {blocked ? <button type="button" className="k-text" onClick={() => tellPhone({ type: 'notice-settings' })}>Open settings</button> : !alertsOn && <button type="button" className="k-text" disabled={busy} onClick={() => void enable()}>{busy ? 'Enabling…' : 'Enable alerts'}</button>}</div>
        {alertsOn && <div className="k-row"><button type="button" className="k-text f-flush" onClick={() => { tellPhone({ type: 'notice-test' }); setAlertMessage('Test sent. Swipe down from the top of your screen to see it.'); }}>Send a test alert</button><button type="button" className="k-text" onClick={turnOffAlerts}>Turn off</button></div>}
        <div className="k-row"><span className="k-grow"><strong>Nutrition on lock screen</strong><small>Today’s calories, protein, carbs and fats. Anyone holding your phone can see them.</small></span><Switch label="Nutrition on lock screen" checked={lock === 'on' && status?.granted === true} disabled={busy || blocked} onChange={() => void showNutrition(!(lock === 'on' && status?.granted === true))}/></div>
      </div>}
      {alertMessage && <p role="status" className="k-notice jn-gap">{alertMessage}</p>}
    </section>
    <section className="k-block" aria-labelledby="notification-settings-title">
      <div className="k-head"><h2 id="notification-settings-title">Daily check-in</h2><span>{reminder?.enabled ? 'On' : 'Off'}</span></div>
      <div className="jn-form">
        <label htmlFor="reminder-time" className="k-label">Reminder time</label>
        <input id="reminder-time" className="k-input" type="time" value={reminderTime} onChange={event => setReminderTime(event.target.value)} disabled={reminderBusy}/>
        <button type="button" className="pq-button is-primary" disabled={reminderBusy || busy} onClick={() => void saveReminder(true)}>{reminderBusy ? 'Saving…' : reminder?.enabled ? 'Update reminder' : 'Save reminder'}</button>
        <p className="k-note">Times use your device’s time zone{reminder?.enabled && reminder.timezone ? `, ${reminder.timezone}` : ''}.</p>
        {reminder?.enabled && <button type="button" className="pq-button" disabled={reminderBusy} onClick={() => void saveReminder(false)}>Turn off</button>}
        {reminderMessage && <p role="status" className="k-notice">{reminderMessage}</p>}
      </div>
    </section>
  </div>;
  return <div className="k-page">
    <PageBar title="Notifications" onBack={onBack} backLabel="Back to Home"><button type="button" className="k-icon" aria-label="Notification settings" onClick={() => setSettings(true)}><Icon name="settings"/></button></PageBar>
    {items.length > 0 && <div className="jn-toolbar" aria-label="Notification actions">
      <span className="jn-muted">{unread ? `${unread} unread` : 'All caught up'}</span>
      {unread > 0 && <button type="button" className="k-text" disabled={clearing} onClick={() => void markAllRead()}>Mark all read</button>}
      {remaining.length > 0 && <button type="button" className="k-text is-danger" aria-label="Clear notifications" disabled={clearing} onClick={() => { setClearFailed(false); setClearSelection({ ids: remaining.slice(0, 1000).map(item => item.id), hasMore: remaining.length > 1000, pinned: Boolean(safety) }); }}>Clear</button>}
    </div>}
    {clearMessage && <p role="status" className="k-notice">{clearMessage}</p>}
    {clearSelection && <DeleteConfirmation title="Clear notifications?" description={`Remove ${clearSelection.ids.length} notification${clearSelection.ids.length === 1 ? '' : 's'}?${clearSelection.pinned ? ' Your pinned safety notice will stay.' : ''}`} confirmLabel="Clear notifications" busyLabel="Clearing…" busy={clearing} error={clearFailed ? 'Could not clear notifications. Please try again.' : undefined} onCancel={() => setClearSelection(null)} onConfirm={() => void clearRecent()}/>}
    {error && !clearFailed && <div role="alert" className="k-notice is-danger"><p>{error}</p><button type="button" className="k-text" onClick={() => void refresh()}>Try again</button></div>}
    {clearFailed && !clearSelection && <p role="alert" className="k-notice is-danger">Could not clear notifications. Please try again.</p>}
    {loading && !items.length ? <p role="status" className="k-note">Loading notifications…</p> : !items.length && !error ? <div className="k-empty jn-none"><IconTile name="bell" tone="green"/><strong>You’re all caught up</strong></div> : <>
      {safety && <section className="jn-safety" aria-label="Pinned safety notice">
        <IconTile name="shield" tone="red"/>
        <div className="jn-grow"><span className="jn-safety-label">Safety notice · pinned</span><strong>{safety.title}</strong><p>{safety.body}</p><span className="jn-muted">{safety.createdAt ? new Date(safety.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : safety.time}</span>{safety.unread && <button type="button" className="k-text" onClick={() => void markRead(safety.id)}>Mark as read</button>}</div>
      </section>}
      {remaining.length > 0 && <section aria-label="Your notifications">{days.map(day => <div key={day.label} className="jn-note-day"><h2>{day.label}</h2><div className="k-group">{day.rows.map(item => <button type="button" className={`k-row jn-note${item.unread ? ' is-unread' : ''}`} key={item.id} onClick={() => { if (item.unread) void markRead(item.id); }} aria-label={`${item.title}, ${item.body}${item.unread ? ', unread, mark as read' : ''}`}><IconTile name={item.icon} tone={toneOf(item.icon)}/><span className="k-grow"><strong>{item.title}</strong><small>{item.body}</small>{!item.createdAt && <small>{item.time}</small>}</span>{item.unread && <span className="notification-unread-label jn-new">New</span>}</button>)}</div></div>)}</section>}
    </>}
  </div>;
}
