"use client";
import { useEffect, useRef, useState } from 'react';
import { api, ApiRequestError } from '../../lib/api';

export type SessionAnswer = { rating: number; tags: string[]; notes?: string };

// Mirrors SESSION_FEEDBACK_TAGS on the server.
const TAGS: [string, string][] = [['great_session', 'Great session'], ['right_length', 'Right length'], ['too_long', 'Too long'], ['too_short', 'Too short'], ['too_hard', 'Too hard'], ['too_easy', 'Too easy'], ['low_energy', 'Low energy'], ['needs_variety', 'Needs more variety'], ['unclear_instructions', 'Unclear instructions']];
const RATING_WORDS = ['', 'Poor', 'Fair', 'Good', 'Great', 'Excellent'];

/** One overall rating for the whole workout: stars, quick tags and a comment. */
/** Asked once when the workout report closes; "Not now", Escape or Android Back skip it and carry on. */
export function SessionFeedbackDialog({ sessionRef, onDone }: { sessionRef: string; onDone: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  // Open as a bottom sheet with focus on the sheet itself, so no field grabs focus and the keyboard stays closed.
  useEffect(() => { const element = dialog.current; element?.showModal(); element?.focus(); }, []);
  return <dialog ref={dialog} tabIndex={-1} className="session-feedback-dialog" aria-labelledby="session-feedback-title"
    onCancel={event => { event.preventDefault(); onDone(); }}
    onClick={event => { if (event.target === event.currentTarget) onDone(); }}>
    <span className="session-sheet-handle" aria-hidden="true"/>
    <button type="button" className="session-sheet-close" aria-label="Close" onClick={onDone}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button>
    <SessionFeedback sessionRef={sessionRef} compact onSaved={() => window.setTimeout(onDone, 900)}/>
    <button type="button" className="session-feedback-skip" onClick={onDone}>Not now</button>
  </dialog>;
}

export default function SessionFeedback({ sessionRef, saved, onSaved, compact = false }: { sessionRef: string; saved?: SessionAnswer | null; onSaved?: () => void; compact?: boolean }) {
  const [rating, setRating] = useState(saved?.rating ?? 0);
  const [tags, setTags] = useState<string[]>(saved?.tags ?? []);
  const [notes, setNotes] = useState(saved?.notes ?? '');
  const [state, setState] = useState<'ready' | 'saving' | 'saved'>(saved ? 'saved' : 'ready');
  const [error, setError] = useState('');
  useEffect(() => { if (!saved) return; setRating(saved.rating); setTags(saved.tags); setNotes(saved.notes ?? ''); setState('saved'); }, [saved]);
  const touch = () => { if (state === 'saved') setState('ready'); setError(''); };

  async function save() {
    if (!rating) { setError('Choose a star rating first.'); return; }
    setState('saving'); setError('');
    try { await api.saveSessionFeedback({ sessionRef, rating, tags, notes: notes.trim() || undefined }); setState('saved'); onSaved?.(); }
    catch (err) {
      const code = err instanceof ApiRequestError ? err.statusCode : 0;
      setError(code === 404 ? 'Session feedback is not available on the server yet. Please try again after the next update.' : code === 401 || code === 403 ? 'Sign in again to save feedback.' : 'Could not save your feedback. Check your connection and try again.');
      setState('ready');
    }
  }

  return <section className="session-feedback" aria-labelledby="session-feedback-title">
    <div className="manual-report-section-title"><div>{!compact && <span>YOUR FEEDBACK</span>}<h3 id="session-feedback-title">How was this session overall?</h3></div></div>
    <fieldset className="session-stars" onChange={touch}>
      <legend>Rate this session from 1 to 5 stars</legend>
      {[1, 2, 3, 4, 5].map(value => <label key={value} className={value <= rating ? 'is-on' : ''}>
        <input type="radio" name="session-rating" value={value} checked={rating === value} onChange={() => setRating(value)} aria-label={`${value} ${value === 1 ? 'star' : 'stars'} – ${RATING_WORDS[value]}`}/>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 2.8 2.8 5.8 6.3.9-4.6 4.4 1.1 6.3L12 17.2l-5.6 3 1.1-6.3-4.6-4.4 6.3-.9z"/></svg>
      </label>)}
      <span className="session-stars-word" aria-hidden="true">{rating ? RATING_WORDS[rating] : 'Tap a star'}</span>
    </fieldset>
    {(!compact || rating > 0) && <>
    <fieldset className="session-tags">
      <legend>What stood out? <em>optional</em></legend>
      <div>{TAGS.map(([id, label]) => <button type="button" key={id} aria-pressed={tags.includes(id)} onClick={() => { touch(); setTags(current => current.includes(id) ? current.filter(tag => tag !== id) : [...current, id]); }}>{label}</button>)}</div>
    </fieldset>
    <label className="session-notes"><span>Comments or ideas to improve <em>optional</em></span>
      <textarea value={notes} maxLength={1000} rows={3} onChange={event => { touch(); setNotes(event.target.value); }} placeholder="What should change next time? Exercises, pacing, rest, anything."/>
      <small aria-hidden="true">{notes.length}/1000</small>
    </label>
    <button type="button" className="session-feedback-save" onClick={save} disabled={state === 'saving' || state === 'saved'}>{state === 'saving' ? 'Saving…' : state === 'saved' ? 'Feedback saved' : saved ? 'Update feedback' : 'Send feedback'}</button>
    </>}
    {state === 'saved' && <p role="status" className="session-feedback-note">Thanks — your coach uses this to tune the next sessions.</p>}
    {error && <p role="alert" className="workout-feedback-error">{error}</p>}
  </section>;
}
