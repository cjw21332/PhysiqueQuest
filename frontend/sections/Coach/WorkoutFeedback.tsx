"use client";
import { useEffect, useState, type FormEvent } from 'react';
import { api, ApiRequestError } from '../../lib/api';
import { titleCase } from '../../lib/titleCase';
import './workout-feedback.css';

const MAX_PAIN_LOCATIONS = 10;
const MAX_PAIN_LENGTH = 40;

type Status = { state: 'ready' | 'saving' | 'saved' } | { state: 'error'; message: string };

export function parsePainLocations(raw: string) {
  return [...new Set(raw.split(',').map(value => value.trim()).filter(Boolean))];
}

export type ExerciseAnswer = { exercise: string; rpe: number; difficulty: string; enjoyment?: number; painLocations: string[]; notes?: string };
const DIFFICULTY: Record<string, string> = { too_easy: 'Too easy', just_right: 'Just right', too_hard: 'Too hard' };
const cacheKey = (sessionRef: string) => `pq-exercise-feedback:${sessionRef}`;
export const answerKey = (exercise: string) => exercise.trim().toLocaleLowerCase();

/** Answers given mid-workout, kept on this device so the report can show them even before the server has them. */
export function cachedAnswers(sessionRef?: string): Record<string, ExerciseAnswer> {
  if (!sessionRef || typeof localStorage === 'undefined') return {};
  try { return JSON.parse(localStorage.getItem(cacheKey(sessionRef)) || '{}'); } catch { return {}; }
}
function cacheAnswer(sessionRef: string | undefined, answer: ExerciseAnswer) {
  if (!sessionRef) return;
  try { localStorage.setItem(cacheKey(sessionRef), JSON.stringify({ ...cachedAnswers(sessionRef), [answerKey(answer.exercise)]: answer })); } catch { /* storage full or blocked: the server copy still counts */ }
}
export const answerSummary = (answer: ExerciseAnswer) => [`Effort ${answer.rpe}/10`, DIFFICULTY[answer.difficulty] ?? answer.difficulty, answer.enjoyment ? `Enjoyment ${answer.enjoyment}/5` : '', answer.painLocations.length ? `Pain: ${answer.painLocations.join(', ')}` : ''].filter(Boolean).join(' · ');

export default function WorkoutFeedback({ source, exercise, sessionRef, saved }: { source: 'manual' | 'pose'; exercise: string; sessionRef?: string; saved?: ExerciseAnswer }) {
  const [status, setStatus] = useState<Status>({ state: 'ready' });
  const [answer, setAnswer] = useState<ExerciseAnswer | undefined>(saved);
  const [editing, setEditing] = useState(false);
  useEffect(() => { if (saved) setAnswer(saved); }, [saved]);
  const name = titleCase(exercise);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const painLocations = parsePainLocations(String(fields.get('pain') || ''));
    if (painLocations.length > MAX_PAIN_LOCATIONS) { setStatus({ state: 'error', message: `Enter up to ${MAX_PAIN_LOCATIONS} pain locations.` }); return; }
    if (painLocations.some(value => value.length > MAX_PAIN_LENGTH)) { setStatus({ state: 'error', message: `Keep each pain location to ${MAX_PAIN_LENGTH} characters, for example "left knee".` }); return; }
    setStatus({ state: 'saving' });
    try {
      const next: ExerciseAnswer = { exercise, rpe: Number(fields.get('rpe')), difficulty: String(fields.get('difficulty')),
        enjoyment: Number(fields.get('enjoyment')) || undefined, painLocations, notes: String(fields.get('notes') || '').trim() || undefined };
      await api.saveWorkoutFeedback({ source, sessionRef, ...next });
      cacheAnswer(sessionRef, next);
      setAnswer(next); setEditing(false);
      setStatus({ state: 'saved' });
    } catch (error) {
      const code = error instanceof ApiRequestError ? error.statusCode : 0;
      setStatus({ state: 'error', message: code === 404 ? 'Feedback is not available on the server yet. Please try again after the next update.'
        : code === 400 ? 'Some answers could not be accepted. Check the values and try again.'
        : code === 401 || code === 403 ? 'Sign in again to save feedback.'
        : 'Could not save feedback. Check your connection and try again.' });
    }
  }
  if (answer && !editing) return <div className="workout-feedback workout-feedback-answered">
    <div><strong>{status.state === 'saved' ? `Saved — thanks!` : 'Your feedback'}</strong><p role="status">{answerSummary(answer)}</p>{answer.notes && <p className="workout-feedback-notes">“{answer.notes}”</p>}</div>
    <button type="button" className="workout-feedback-edit" onClick={() => { setEditing(true); setStatus({ state: 'ready' }); }} aria-label={`Edit feedback for ${name}`}>Edit</button>
  </div>;
  const saving = status.state === 'saving';
  return <details className="workout-feedback" open={editing || undefined}><summary>How did {name} feel?</summary>
    <form onSubmit={submit} onChange={() => { if (status.state === 'error') setStatus({ state: 'ready' }); }}>
      <label>Effort (1 = very easy, 10 = maximal)<input required type="number" inputMode="numeric" name="rpe" min="1" max="10" step="1" defaultValue={answer?.rpe}/></label>
      <label>Difficulty<select required name="difficulty" defaultValue={answer?.difficulty ?? ''}><option value="" disabled>Choose difficulty</option><option value="too_easy">Too easy</option><option value="just_right">Just right</option><option value="too_hard">Too hard</option></select></label>
      <label>Enjoyment (optional, 1 to 5)<input type="number" inputMode="numeric" name="enjoyment" min="1" max="5" step="1" defaultValue={answer?.enjoyment}/></label>
      <label>Pain locations (optional, separated by commas)<input name="pain" defaultValue={answer?.painLocations.join(', ')} maxLength={(MAX_PAIN_LENGTH + 2) * MAX_PAIN_LOCATIONS} placeholder="e.g. left knee, lower back"/></label>
      <label>Private notes (optional)<textarea name="notes" maxLength={500} defaultValue={answer?.notes}/></label>
      <p className="workout-feedback-note">Your feedback keeps this exercise in your plan and adjusts its sets or reps, with a tip for next time. Pain locations and notes are stored privately and never shared with chat. Sharp or lasting pain should be checked by a health professional.</p>
      <button disabled={saving}>{saving ? 'Saving…' : 'Save feedback'}</button>
      {status.state === 'error' && <p role="alert" className="workout-feedback-error">{status.message}</p>}
    </form></details>;
}
