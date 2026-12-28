'use client';

import { useEffect, useRef, useState } from 'react';
import Sheet from '../../components/Sheet';

const NAME_LIMIT = 120;

/** Rename sheet for a workout or one of its exercises. Replacing an exercise uses ExercisePicker. */
export default function WorkoutEditor({ title, label, hint, initialName, busy, error, onSave, onClose }: {
  title: string; label: string; hint: string; initialName: string; busy: boolean; error: string;
  onSave: (name: string) => void; onClose: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(initialName);
  useEffect(() => { input.current?.focus(); input.current?.select(); }, []);
  const trimmed = name.trim();
  return <Sheet title={title} description={hint} busy={busy} onClose={onClose}>
    <form className="wo-rename" onSubmit={event => { event.preventDefault(); if (!trimmed) return; if (trimmed === initialName.trim()) onClose(); else onSave(trimmed); }}>
      <div className="k-field"><label htmlFor="workout-editor-name">{label}</label>
        <input ref={input} id="workout-editor-name" className="k-input" maxLength={NAME_LIMIT} required value={name} disabled={busy} onChange={event => setName(event.target.value)} enterKeyHint="done" autoComplete="off"/></div>
      {error && <p className="k-error" role="alert">{error}</p>}
      <div className="k-pair"><button type="button" className="pq-button" disabled={busy} onClick={onClose}>Cancel</button>
        <button type="submit" className="pq-button is-primary" disabled={busy || !trimmed}>{busy ? 'Saving…' : 'Save name'}</button></div>
    </form>
  </Sheet>;
}
