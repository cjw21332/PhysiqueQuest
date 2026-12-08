'use client';
import { useEffect, useState, type ReactNode } from 'react';
import { titleCase } from '../../lib/titleCase';
import { exerciseHistory } from '../../lib/exerciseHistory';
import { useWorkoutHistory } from '../../hooks/useWorkoutHistory';

// Library detail additions from the Bitalyze review: muscle roles, How to / History tabs and personal notes.
const NOTE_LIMIT = 1000;
const noteKey = (id: string) => `pq-exercise-note:${id}`;
const dateLabel = (iso: string) => new Date(iso).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });

export default function ExerciseInsights({ exerciseId, primary, secondary, children }: { exerciseId: string; primary: string[]; secondary: string[]; children: ReactNode }) {
  const [tab, setTab] = useState<'how' | 'history'>('how');
  const { workouts, workoutLoading } = useWorkoutHistory();
  const sessions = exerciseHistory(workouts, exerciseId);
  // shortcut: notes live on this device only; sync them through the API like personal exercises when that is built.
  const [note, setNote] = useState('');
  const [saved, setSaved] = useState('');
  useEffect(() => { const value = localStorage.getItem(noteKey(exerciseId)) ?? ''; setNote(value); setSaved(value); }, [exerciseId]);
  const saveNote = () => { const value = note.trim(); if (value) localStorage.setItem(noteKey(exerciseId), value); else localStorage.removeItem(noteKey(exerciseId)); setNote(value); setSaved(value); };

  return <>
    {(primary.length > 0 || secondary.length > 0) && <section className="library-muscles" aria-labelledby={`muscles-${exerciseId}`}>
      <h4 id={`muscles-${exerciseId}`}>Target muscles</h4>
      <ul>
        {primary.map(muscle => <li key={`p-${muscle}`}><b>{titleCase(muscle)}</b><span className="is-primary">Primary</span></li>)}
        {secondary.map(muscle => <li key={`s-${muscle}`}><b>{titleCase(muscle)}</b><span>Secondary</span></li>)}
      </ul>
    </section>}
    <div className="library-detail-tabs" role="group" aria-label="Exercise details">
      <button type="button" aria-pressed={tab === 'how'} onClick={() => setTab('how')}>How to</button>
      <button type="button" aria-pressed={tab === 'history'} onClick={() => setTab('history')}>History</button>
    </div>
    {tab === 'how' ? children : <section className="library-history" aria-label="Your history">
      {workoutLoading && !sessions.length ? <p role="status">Loading your history…</p> : sessions.length ? <ol>{sessions.map(session => <li key={session.id}><b>{dateLabel(session.date)}</b><span>{session.sets.join(' · ')}</span></li>)}</ol> : <p>No sessions yet. Your sets show here after you log this exercise.</p>}
    </section>}
    <section className="library-notes">
      <label htmlFor={`note-${exerciseId}`}><span>Notes</span><small>Saved on this device</small></label>
      <textarea id={`note-${exerciseId}`} maxLength={NOTE_LIMIT} rows={3} placeholder="Add your personal notes…" value={note} onChange={event => setNote(event.target.value)}/>
      <div><small aria-live="polite">{note.length}/{NOTE_LIMIT}</small><button type="button" className="secondary" disabled={note.trim() === saved} onClick={saveNote}>Save note</button></div>
    </section>
  </>;
}
