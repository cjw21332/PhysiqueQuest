'use client';
import PageBar from '../../components/PageBar';
import Sheet from '../../components/Sheet';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api } from '../../lib/api';
import { equipmentLabel } from '../../lib/equipment';
import { muscleGroups, primaryEquipment, readPersonalExercises, savePersonalExercises, syncPersonalExercises, type PersonalExercise } from '../../lib/personalExercises';
import { Icon } from '../Home/icons';
import DeleteConfirmation from '../../components/DeleteConfirmation';
import { titleCase } from '../../lib/titleCase';
import { IconTile } from '../../components/Tone';
import './me.css';

export default function PersonalExercises({ onBack, readOnly = false }: { onBack: () => void; readOnly?: boolean }) {
  const [items, setItems] = useState<PersonalExercise[]>([]);
  const [name, setName] = useState('');
  const [muscle, setMuscle] = useState(muscleGroups[0]);
  const [equipment, setEquipment] = useState(primaryEquipment[0]);
  const [options, setOptions] = useState<string[]>(primaryEquipment);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<PersonalExercise | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const [error, setError] = useState('');
  const [deleting, setDeleting] = useState<PersonalExercise | null>(null);
  useEffect(() => {
    const load = () => { try { setItems(readPersonalExercises()); } catch { setError('Device storage is unavailable. Your exercises cannot be loaded.'); } };
    load();
    // The account copy arrives after a sync; show it without leaving the screen.
    window.addEventListener('physiquequest-personal-exercises-updated', load);
    void syncPersonalExercises().catch(() => {});
    void api.getExerciseFilters().then(filters => setOptions([...new Set([...primaryEquipment, ...filters.equipments])])).catch(() => {});
    return () => window.removeEventListener('physiquequest-personal-exercises-updated', load);
  }, []);
  useEffect(() => {
    if (!showForm) return;
    const element = dialog.current;
    element?.showModal();
    return () => { element?.close(); if (opener.current?.isConnected) opener.current.focus(); };
  }, [showForm]);
  function openForm(item?: PersonalExercise) {
    if (readOnly) return;
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setEditing(item ?? null);
    setName(item?.name ?? '');
    setMuscle(item?.targetMuscle ?? muscleGroups[0]);
    setEquipment(item?.equipment ?? primaryEquipment[0]);
    setError('');
    setShowForm(true);
  }
  function save(event: FormEvent) {
    event.preventDefault();
    if (readOnly) return;
    const clean = name.trim();
    if (!clean) { setError('Enter an exercise name.'); return; }
    const id = editing?._id ?? `personal-${globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`}`;
    const item: PersonalExercise = { _id: id, name: clean, targetMuscle: muscle, equipment, pose: 'missing' };
    try { const next = editing ? items.map(existing => existing._id === editing._id ? item : existing) : [...items, item]; savePersonalExercises(next); setItems(next); setName(''); setShowForm(false); setError(''); }
    catch { setError('Could not save on this device. Check your browser storage and try again.'); }
  }
  function remove(id: string) {
    if (readOnly) return;
    try { const next = items.filter(item => item._id !== id); savePersonalExercises(next); setItems(next); setError(''); }
    catch { setError('Could not remove the exercise from this device.'); }
  }
  return <section className="k-screen" aria-label="Personal exercises">
    <div className="k-scroll"><div className="k-page">
      <PageBar title="My exercises" backLabel="Back to profile" onBack={onBack}/>
      {error && !showForm && <p className="k-error" role="alert">{error}</p>}
      {items.length ? <ul className="k-group k-enter">{items.map(item => <li key={item._id} className="me-exercise">
        <button type="button" className="k-row" disabled={readOnly} aria-label={`Edit ${titleCase(item.name)}`} onClick={() => openForm(item)}><IconTile name="library-dumbbells" tone="green"/><span className="k-grow"><strong>{titleCase(item.name)}</strong><small>{titleCase(item.targetMuscle)} · {titleCase(equipmentLabel(item.equipment))}</small></span></button>
        <button type="button" className="k-icon is-danger" disabled={readOnly} aria-label={`Delete ${titleCase(item.name)}`} onClick={() => setDeleting(item)}><Icon name="trash" size={20}/></button>
      </li>)}</ul>
        : <div className="k-empty"><IconTile name="library-dumbbells" tone="green"/><h3>No exercises yet</h3><p>Add one the library does not have.</p></div>}
      <footer className="k-dock"><button type="button" className="pq-button is-primary" disabled={readOnly} onClick={() => openForm()}>Add exercise</button></footer>
    </div></div>
    {showForm && <Sheet title={editing ? 'Edit exercise' : 'New exercise'} onClose={() => { setShowForm(false); setError(''); }} footer={<div className="k-pair"><button type="button" className="pq-button" onClick={() => { setShowForm(false); setError(''); }}>Cancel</button><button className="pq-button is-primary" type="submit" form="personal-exercise-form">{editing ? 'Save changes' : 'Save exercise'}</button></div>}>
      <form id="personal-exercise-form" className="f-form" onSubmit={save}>
        <label className="k-field"><span className="k-label">Exercise name</span><input className="k-input" required maxLength={80} value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Bulgarian Split Squat" autoFocus/></label>
        <label className="k-field"><span className="k-label">Target muscle group</span><select className="k-input" value={muscle} onChange={e => setMuscle(e.target.value)}>{[...new Set([...muscleGroups, muscle])].map(value => <option key={value} value={value}>{titleCase(equipmentLabel(value))}</option>)}</select></label>
        <label className="k-field"><span className="k-label">Equipment needed</span><select className="k-input" value={equipment} onChange={e => setEquipment(e.target.value)}>{[...new Set([...options, equipment])].map(value => <option key={value} value={value}>{titleCase(value)}</option>)}</select></label>
        {error && <p className="k-error" role="alert">{error}</p>}
      </form>
    </Sheet>}
    {deleting && <DeleteConfirmation title="Delete this exercise?" description={`${deleting.name} will be removed from this device and your account.`} confirmLabel="Delete exercise" onCancel={() => setDeleting(null)} onConfirm={() => { remove(deleting._id); setDeleting(null); }}/>}
  </section>;
}
