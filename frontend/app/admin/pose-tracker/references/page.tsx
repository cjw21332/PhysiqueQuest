'use client';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { api } from '../../../../lib/api';
import { providerExercises, type TrackingConfig, type ConfigOverride } from '../../../../../backend/src/pose-tracker/exercise-registry';
import PoseTrackerSession from '../../../../sections/Coach/PoseTrackerSession';
import { Card, Icon, PageHeader, SearchBox, State, errorText, humanize, useAdminData } from '../../ui';
import '../../../../sections/Coach/posetracker.css';

const formFor = (row: TrackingConfig): ConfigOverride => ({ trackingMode: row.trackingMode, providerExerciseId: row.providerExerciseId, referenceUuid: row.referenceUuid, generatedAngleConfig: row.generatedAngleConfig, cameraOrientation: row.cameraOrientation, validationStatus: row.validationStatus === 'documentation-mapped' ? 'pending' : row.validationStatus, limitations: row.limitations, verificationNotes: row.verificationNotes ?? '' });

export default function PoseTrackerReferences() {
  const { data, error: loadError, loading, reload } = useAdminData(() => api.getPoseTrackerCoverage(), []);
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<TrackingConfig | null>(null);
  const [form, setForm] = useState<ConfigOverride | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [testing, setTesting] = useState(false);
  const [busy, setBusy] = useState(false);
  const rows = useMemo(() => (data?.records ?? []).filter(row => `${row.name} ${row.exerciseId} ${row.equipment.join(' ')}`.toLowerCase().includes(search.trim().toLowerCase())), [data, search]);
  useEffect(() => { if (selected && window.matchMedia('(max-width: 1100px)').matches) document.getElementById('adm-reference')?.scrollIntoView({ block: 'start' }); }, [selected]);
  const choose = (row: TrackingConfig) => { setSelected(row); setForm(formFor(row)); setTesting(false); setNotice(''); setError(''); };
  /** Any change to what is tracked needs a new check before members get it. */
  const change = (next: Partial<ConfigOverride>) => setForm(current => current && { ...current, validationStatus: 'pending', verificationNotes: '', ...next });

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!selected || !form || busy) return;
    setBusy(true); setError(''); setNotice('');
    try { setSelected(await api.savePoseTrackerConfig(selected.exerciseId, { ...form, limitations: form.limitations.map(line => line.trim()).filter(Boolean) })); setNotice(`Saved as ${form.validationStatus}.`); reload(); }
    catch (e) { setError(errorText(e, 'Could not save this exercise.')); }
    finally { setBusy(false); }
  }

  return <main className="adm-page">
    <PageHeader title="Exercise references" subtitle="Which movement the camera compares each exercise with. Being in this list does not mean the tracking was checked.">
      <a className="adm-btn" href="https://app.posetracker.com/reference-movements/list" target="_blank" rel="noreferrer">Open PoseTracker</a>
    </PageHeader>
    <div className="adm-refs">
      <Card title={data ? `${rows.length} ${rows.length === 1 ? 'exercise' : 'exercises'}` : 'Exercises'}>
        <SearchBox value={search} onChange={setSearch} label="Search the catalogue" placeholder="Search exercise or equipment" />
        <State loading={loading && !data} error={loadError} onRetry={reload} empty={data && !rows.length ? 'No exercise matches.' : false}>
          <ul className="adm-refs-list">{rows.slice(0, 200).map(row => <li key={row.exerciseId}><button type="button" aria-pressed={selected?.exerciseId === row.exerciseId} onClick={() => choose(row)}><strong>{row.name}</strong><small>{[row.equipment.join(', '), humanize(row.validationStatus)].filter(Boolean).join(', ')}</small></button></li>)}</ul>
          {rows.length > 200 && <p className="adm-footnote">Showing the first 200. Search to narrow the list.</p>}
        </State>
      </Card>
      <div id="adm-reference" className={`adm-refs-detail${selected ? '' : ' is-empty'}`}><Card title={selected?.name}>
        {!selected || !form ? <div className="adm-state adm-state-tall">Pick an exercise to set up its tracking.</div> : testing
          ? <PoseTrackerSession key={`${selected.exerciseId}:${selected.updatedAt}`} exercise={{ _id: selected.exerciseId, name: selected.name, equipments: selected.equipment, targetMuscles: selected.targetMuscles }} adminTest onExit={() => setTesting(false)} onVerified={evidence => { setForm({ ...form, verificationNotes: evidence }); setNotice('Test evidence added to the notes. Check the movement yourself before choosing verified.'); setTesting(false); }} />
          : <form className="adm-form" onSubmit={save}>
            <p className="adm-sub">{[selected.equipment.join(', '), selected.targetMuscles.join(', ')].filter(Boolean).join('. Works ')}</p>
            <label className="adm-field">Tracking<select value={form.trackingMode} onChange={e => change({ trackingMode: e.target.value as ConfigOverride['trackingMode'], providerExerciseId: undefined, referenceUuid: undefined, generatedAngleConfig: e.target.value === 'generated-angle' ? selected.generatedAngleConfig : undefined })}><option value="unavailable">Not available</option><option value="builtin">Built-in exercise</option><option value="reference">Your own reference</option>{selected.generatedAngleConfig && <option value="generated-angle">Joint angle</option>}</select></label>
            {form.trackingMode === 'builtin' && <label className="adm-field">PoseTracker exercise<select value={form.providerExerciseId ?? ''} onChange={e => change({ providerExerciseId: e.target.value })}><option value="">Choose one</option>{providerExercises.map(id => <option key={id}>{id}</option>)}</select></label>}
            {form.trackingMode === 'reference' && <label className="adm-field">Reference ID<input value={form.referenceUuid ?? ''} onChange={e => change({ referenceUuid: e.target.value })} /><small className="adm-dim">Record one good repetition in PoseTracker, then paste its ID.</small></label>}
            <div className="adm-form-row">
              <label className="adm-field">Camera<select value={form.cameraOrientation} onChange={e => setForm({ ...form, cameraOrientation: e.target.value as ConfigOverride['cameraOrientation'], validationStatus: 'pending' })}>{['pending', 'front', 'side', 'reference'].map(value => <option key={value} value={value}>{humanize(value)}</option>)}</select></label>
              <label className="adm-field">Status<select value={form.validationStatus} onChange={e => setForm({ ...form, validationStatus: e.target.value as ConfigOverride['validationStatus'] })}>{['pending', 'verified', 'disabled'].map(value => <option key={value} value={value}>{humanize(value)}</option>)}</select></label>
            </div>
            <label className="adm-field">Limits, one per line<textarea rows={3} value={form.limitations.join('\n')} onChange={e => setForm({ ...form, limitations: e.target.value.split('\n') })} /></label>
            <label className="adm-field">How it was checked<textarea rows={4} value={form.verificationNotes ?? ''} onChange={e => setForm({ ...form, verificationNotes: e.target.value })} /></label>
            {error && <p role="alert" className="adm-form-error"><Icon name="alert" size={16} />{error}</p>}
            {notice && <p role="status" className="adm-form-notice"><Icon name="check" size={16} />{notice}</p>}
            <div className="adm-confirm-actions" style={{ marginTop: 4 }}><button type="button" className="adm-btn" disabled={busy} onClick={() => setTesting(true)}>Test the saved setup</button><button className="adm-btn adm-btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button></div>
          </form>}
      </Card></div>
    </div>
  </main>;
}
