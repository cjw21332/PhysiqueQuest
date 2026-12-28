'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Icon } from '../Home/icons';
import PageBar from '../../components/PageBar';
import Switch from '../../components/Switch';
import { IconTile, type Tone } from '../../components/Tone';
import { WhatsNewSheet } from '../../components/WhatsNew';
import { PolicyDocument } from '../../components/PolicyDocuments';
import { useSettings } from '../../hooks/useSettings';
import { useBackendConnection } from '../../hooks/useBackendConnection';
import { OPEN_TOUR } from '../../lib/tour';

function Row({ icon, tone, title, onClick, disabled = false }: { icon: string; tone: Tone; title: string; onClick: () => void; disabled?: boolean }) {
  return <button className="k-row" type="button" disabled={disabled} onClick={onClick}>
    <IconTile name={icon} tone={tone}/>
    <span className="k-grow"><strong>{title}</strong></span>
    <Icon name="chevron-right" size={20}/>
  </button>;
}

/** Everything about the app and the account, behind the gear on Profile. */
export default function Settings({ error, onError, onBack, onPassword, onFeedback, onTerms, onLogout }: {
  error: string; onError: (message: string) => void; onBack: () => void; onPassword: () => void; onFeedback: () => void; onTerms: () => void; onLogout?: () => void;
}) {
  const router = useRouter();
  const connected = useBackendConnection();
  const { settings, loading, error: loadError, updateSettings, retry } = useSettings();
  const [news, setNews] = useState(false);
  const save = async (patch: Parameters<typeof updateSettings>[0], failed: string) => { onError(''); try { await updateSettings(patch); } catch (cause) { onError(cause instanceof Error ? cause.message : failed); } };

  return <section className="k-screen" aria-label="Settings">
    <div className="k-scroll"><div className="k-page">
      <PageBar title="Settings" backLabel="Back to profile" onBack={onBack}/>
      {!connected && <p className="k-notice" role="status">Offline · saved information is read-only.</p>}
      {connected && (loadError || error) && <p className="k-notice is-danger" role="alert">{loadError || error}</p>}

      <section className="k-enter">
        <div className="k-head"><h3>Safety</h3></div>
        <div className="k-group">
          {loading ? <p className="k-row" role="status">Loading saved settings…</p> : loadError ? (connected ? <button type="button" className="k-row" onClick={() => void retry()}>Settings did not load. Try again</button> : <p className="k-row" role="status">Settings are not saved on this device yet.</p>) : <>
            <div className="k-row"><IconTile name="pulse" tone="red"/><span className="k-grow"><strong>Inactivity monitoring</strong><small>Not active in manual workouts</small></span><Switch label="Inactivity monitoring" checked={settings.inactivity} disabled={!connected} onChange={() => void save({ inactivity: !settings.inactivity }, 'Could not save settings.')}/></div>
            <div className="me-threshold-row">
              <p><strong>Inactivity threshold</strong><small>Time without movement before we check on you</small></p>
              <div className="k-seg" role="group" aria-label="Inactivity threshold">
                {([30, 45, 60] as const).map(value => <button type="button" key={value} disabled={!connected} aria-pressed={settings.threshold === value} onClick={() => void save({ threshold: value }, 'Could not save threshold.')}>{value} s</button>)}
              </div>
            </div>
          </>}
        </div>
        <p className="k-note me-alarm"><b>Emergency alarm volume</b> Android uses maximum available volume. On other devices, your volume settings apply; system restrictions may limit sound.</p>
      </section>

      <section className="k-block">
        <div className="k-head"><h3>Account</h3></div>
        <div className="k-group">
          {!loading && !loadError && <div className="k-row"><IconTile name="trophy" tone="violet"/><span className="k-grow"><strong>Show me on leaderboard</strong><small>Other members can see your rank and points</small></span><Switch label="Show me on leaderboard" checked={settings.showLeaderboard} disabled={!connected} onChange={() => void save({ showLeaderboard: !settings.showLeaderboard }, 'Could not save settings.')}/></div>}
          <Row icon="bell" tone="amber" title="Notifications" onClick={() => router.push('/home/notifications')}/>
          <Row icon="key" tone="green" title="Change password" disabled={!connected} onClick={onPassword}/>
        </div>
      </section>

      <section className="k-block">
        <div className="k-head"><h3>About</h3></div>
        <div className="k-group">
          <Row icon="book-open" tone="green" title="App tour" onClick={() => window.dispatchEvent(new Event(OPEN_TOUR))}/>
          <Row icon="lightbulb" tone="amber" title="What's new" onClick={() => setNews(true)}/>
          <Row icon="star" tone="violet" title="Send feedback" disabled={!connected} onClick={onFeedback}/>
          <Row icon="shield" tone="sky" title="Terms and privacy" onClick={onTerms}/>
          <button type="button" className="k-row is-danger" onClick={() => onLogout?.()}><IconTile name="logout" tone="red"/><span className="k-grow"><strong>Log out</strong></span></button>
        </div>
      </section>
    </div></div>
    {news && <WhatsNewSheet onClose={() => setNews(false)}/>}
  </section>;
}

export function TermsAndPrivacy({ onBack }: { onBack: () => void }) {
  return <section className="k-screen" aria-label="Terms and privacy">
    <div className="k-scroll"><div className="k-page">
      <PageBar title="Terms and privacy" backLabel="Back to settings" onBack={onBack}/>
      {(['terms', 'privacy', 'camera'] as const).map(kind => <PolicyDocument key={kind} kind={kind}/>)}
      {/* The 3D body's license asks for a credit inside the app. */}
      <p><a href="/third-party-icons.txt" target="_blank" rel="noreferrer">Credits and licenses</a></p>
    </div></div>
  </section>;
}
