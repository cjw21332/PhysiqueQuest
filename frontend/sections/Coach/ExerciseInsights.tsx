'use client';
import { useEffect, useState, type ReactNode } from 'react';
import { titleCase } from '../../lib/titleCase';
import { exerciseHistory } from '../../lib/exerciseHistory';
import { countAccuracy, formSessions, formTrend } from '../../lib/formHistory';
import { useWorkoutHistory } from '../../hooks/useWorkoutHistory';

// Library detail additions from the Bitalyze review: muscle roles, How to / History tabs and personal notes.
const NOTE_LIMIT = 1000;
const noteKey = (id: string) => `pq-exercise-note:${id}`;
const dateLabel = (iso: string) => new Date(iso).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });

export default function ExerciseInsights({ exerciseId, primary, secondary, children }: { exerciseId: string; primary: string[]; secondary: string[]; children: ReactNode }) {
  const [tab, setTab] = useState<'how' | 'history'>('how');
  const { workouts, workoutLoading } = useWorkoutHistory();
  const sessions = exerciseHistory(workouts, exerciseId);
  const form = formSessions(workouts, exerciseId), trend = formTrend(form).slice(0, 3), accuracy = countAccuracy(workouts, exerciseId);
  // shortcut: notes live on this device only; sync them through the API like personal exercises when that is built.
  const [note, setNote] = useState('');
  const [saved, setSaved] = useState('');
  useEffect(() => { const value = localStorage.getItem(noteKey(exerciseId)) ?? ''; setNote(value); setSaved(value); }, [exerciseId]);
  const saveNote = () => { const value = note.trim(); if (value) localStorage.setItem(noteKey(exerciseId), value); else localStorage.removeItem(noteKey(exerciseId)); setNote(value); setSaved(value); };

  return <>
    {(primary.length > 0 || secondary.length > 0) && <section className="lib-muscles" aria-labelledby={`muscles-${exerciseId}`}>
      <h4 id={`muscles-${exerciseId}`}>Target muscles</h4>
      <ul>
        {primary.map(muscle => <li key={`p-${muscle}`}><b>{titleCase(muscle)}</b><span>Primary</span></li>)}
        {secondary.map(muscle => <li key={`s-${muscle}`} className="is-secondary"><b>{titleCase(muscle)}</b><span>Secondary</span></li>)}
      </ul>
    </section>}
    <div className="k-seg" role="group" aria-label="Exercise details">
      <button type="button" aria-pressed={tab === 'how'} onClick={() => setTab('how')}>How to</button>
      <button type="button" aria-pressed={tab === 'history'} onClick={() => setTab('history')}>History</button>
    </div>
    {tab === 'how' ? children : <section className="lib-history" aria-label="Your history">
      {workoutLoading && !sessions.length ? <p role="status">Loading your history…</p> : sessions.length ? <ol>{sessions.map(session => <li key={session.id}><b>{dateLabel(session.date)}</b><span>{session.sets.join(' · ')}</span></li>)}</ol> : <p>No sessions yet.</p>}
      {form.length > 0 && <div className="lib-form"><h4>Form from the camera</h4>
        {trend.length > 0 ? <ul>{trend.map(row => <li key={row.issue}><b>{row.label[0].toUpperCase() + row.label.slice(1)}</b><span>{row.now} of {row.nowReps} reps last session, {row.before} of {row.beforeReps} before. {row.direction === 'better' ? 'Improving.' : row.direction === 'worse' ? 'Watch this one.' : 'About the same.'}</span></li>)}</ul> : <p>{form.length === 1 ? 'Track one more session to see a trend.' : 'Nothing to fix in your last two sessions.'}</p>}
        <ol>{form.slice(0, 5).map(session => <li key={session.id}><b>{dateLabel(session.date)}</b><span>{session.clean} of {session.reps} reps clean</span></li>)}</ol></div>}
      {accuracy && <p className="lib-accuracy">The camera’s count was within 1 rep of what you saved in {accuracy.withinOne} of {accuracy.sets} {accuracy.sets === 1 ? 'set' : 'sets'}.</p>}
    </section>}
    <section className="lib-notes">
      <label className="k-label" htmlFor={`note-${exerciseId}`}><span>Notes</span> <small>Saved on this device</small></label>
      <textarea className="k-input" id={`note-${exerciseId}`} maxLength={NOTE_LIMIT} rows={3} placeholder="Add your personal notes…" value={note} onChange={event => setNote(event.target.value)}/>
      <div><small aria-live="polite">{note.length}/{NOTE_LIMIT}</small><button type="button" className="k-text" disabled={note.trim() === saved} onClick={saveNote}>Save note</button></div>
    </section>
  </>;
}
