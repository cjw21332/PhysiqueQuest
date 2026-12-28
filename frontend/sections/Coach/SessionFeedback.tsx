"use client";
import { useEffect, useRef, useState } from 'react';
import { api, ApiRequestError } from '../../lib/api';
import { Icon } from '../Home/icons';

export type SessionAnswer = { rating: number; tags: string[]; notes?: string };

// Mirrors SESSION_FEEDBACK_TAGS on the server.
const TAGS: [string, string][] = [['great_session', 'Great session'], ['right_length', 'Right length'], ['too_long', 'Too long'], ['too_short', 'Too short'], ['too_hard', 'Too hard'], ['too_easy', 'Too easy'], ['low_energy', 'Low energy'], ['needs_variety', 'Needs more variety'], ['unclear_instructions', 'Unclear instructions']];
const RATING_WORDS = ['', 'Poor', 'Fair', 'Good', 'Great', 'Excellent'];

/** One overall rating for the whole workout. A star is saved as it is tapped; tags and a comment are optional and sent together. */
export default function SessionFeedback({ sessionRef, saved }: { sessionRef: string; saved?: SessionAnswer | null }) {
  const [rating, setRating] = useState(saved?.rating ?? 0);
  const [tags, setTags] = useState<string[]>(saved?.tags ?? []);
  const [notes, setNotes] = useState(saved?.notes ?? '');
  const [state, setState] = useState<'ready' | 'saving' | 'saved'>(saved ? 'saved' : 'ready');
  const [error, setError] = useState('');
  const touch = () => { setState('ready'); setError(''); };
  // One request at a time, so the last answer is the one that stays.
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const send = (value: number) => {
    const answer = { sessionRef, rating: value, tags, notes: notes.trim() || undefined };
    return queue.current = queue.current.catch(() => {}).then(() => api.saveSessionFeedback(answer));
  };
  // Leaving is one tap and never asks, so anything not sent yet goes out then.
  const unsent = useRef<() => void>(() => {});
  unsent.current = () => { if (rating && state === 'ready') void send(rating).catch(() => {}); };
  useEffect(() => () => unsent.current(), []);

  async function save(value: number) {
    setState('saving'); setError('');
    const request = send(value);
    try { await request; if (queue.current === request) setState(current => current === 'saving' ? 'saved' : current); }
    catch (err) {
      const code = err instanceof ApiRequestError ? err.statusCode : 0;
      setError(code === 404 ? 'Session feedback is not available on the server yet. Please try again after the next update.' : code === 401 || code === 403 ? 'Sign in again to save feedback.' : 'Could not save your feedback. Check your connection and try again.');
      setState('ready');
    }
  }

  return <section className="session-feedback" aria-labelledby="session-feedback-title">
    <h3 id="session-feedback-title">How was this session overall?</h3>
    <fieldset className="session-stars">
      <legend className="visually-hidden">Rate this session from 1 to 5 stars</legend>
      {[1, 2, 3, 4, 5].map(value => <label key={value} className={value <= rating ? 'is-on' : ''}>
        <input type="radio" name="session-rating" value={value} checked={rating === value} onChange={() => { setRating(value); void save(value); }} aria-label={`${value} ${value === 1 ? 'star' : 'stars'}: ${RATING_WORDS[value]}`}/>
        <Icon name="rating" weight={value <= rating ? 'fill' : 'regular'} size={40}/>
      </label>)}
      <span className="session-stars-word" aria-hidden="true">{RATING_WORDS[rating]}</span>
    </fieldset>
    {rating > 0 && <>
    <fieldset className="session-tags">
      <legend>What stood out? <em>optional</em></legend>
      <div className="k-chips">{TAGS.map(([id, label]) => <button type="button" className="k-chip" key={id} aria-pressed={tags.includes(id)} onClick={() => { touch(); setTags(current => current.includes(id) ? current.filter(tag => tag !== id) : [...current, id]); }}>{label}</button>)}</div>
    </fieldset>
    <label className="k-field"><span className="k-label">Comments or ideas to improve <em>optional</em></span>
      <textarea className="k-input" value={notes} maxLength={1000} rows={3} onChange={event => { touch(); setNotes(event.target.value); }} placeholder="What should change next time?"/>
    </label>
    <button type="button" className="pq-button" onClick={() => void save(rating)} disabled={state !== 'ready'}>{state === 'saving' ? 'Saving…' : state === 'saved' ? 'Feedback saved' : 'Send feedback'}</button>
    </>}
    {error && <p role="alert" className="k-error">{error}</p>}
  </section>;
}
