'use client';
import { useEffect, useMemo, useState } from 'react';
import { Icon } from '../Home/icons';
import type { Profile } from '../Home/types';
import type { ProgramExercise, SavedProgram } from '../../lib/api';
import { EQUIPMENT_CHOICES } from '../../lib/equipment';
import { readNote } from '../../lib/noteProgram';
import { linkToLibrary, openLibrary, type Library } from '../../lib/openLibrary';
import { availableEquipment, completeNotes, longerDuration, newDay, withAdditions } from '../../lib/noteSuggest';
import { sessionMinutes, suggestFor, type TrainingContext } from '../../lib/programSuggest';
import PageBar from '../../components/PageBar';
import { newId, programExerciseCount, weekdayLong } from './programModel';

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;
const BENCH = 'Bench';
const EXAMPLE = 'Push day\nBench press 3x8 60 kg\nLateral raise 3x12 10 kg';

/** Paste notes, choose what to add to them, then review the result in the Program builder. */
export default function NoteImport({ profile, ctx, onCancel, onReady }: { profile: Profile; ctx: TrainingContext; onCancel: () => void; onReady: (draft: SavedProgram) => void }) {
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [step, setStep] = useState<'paste' | 'complete'>('paste');
  // Equipment turned the other way from what the notes and Training preference say.
  const [switched, setSwitched] = useState<string[]>([]);
  // What was turned off, so a suggestion that is new after an equipment change starts on.
  const [skipped, setSkipped] = useState<string[]>([]);
  const [library, setLibrary] = useState<Library | null>(null);
  useEffect(() => { void openLibrary().then(setLibrary).catch(() => {}); }, []);
  const note = useMemo(() => { let day = 0; return text.trim() ? readNote(text, newId('prog'), () => `note_${++day}`, profile.days ?? []) : null; }, [text, profile.days]);
  useEffect(() => { document.querySelector('.k-scroll')?.scrollTo({ top: 0 }); }, [step]);
  const flip = (list: string[], item: string) => list.includes(item) ? list.filter(value => value !== item) : [...list, item];

  if (step === 'paste' || !note) {
    const next = () => { if (note) setStep('complete'); else setError('No exercises found. Try one per line, like Bench press 3x8.'); };
    return <div>
      <PageBar title="Import from notes" backLabel="Back to programs" onBack={onCancel}/>
      <textarea className="k-input lx-note-input" aria-label="Your workout notes" aria-invalid={error ? true : undefined} value={text} maxLength={20000} onChange={event => { setText(event.target.value); setError(''); setSkipped([]); setSwitched([]); }} placeholder={EXAMPLE}/>
      {error ? <p className="k-error lx-gap" role="alert">{error}</p>
        : <p className="lx-found" role="status">{note && <><Icon name="check-circle" size={18}/>{plural(programExerciseCount(note.program), 'exercise')} in {plural(note.program.days.length, 'day')}</>}</p>}
      <div className="k-dock"><button type="button" className="pq-button is-primary" disabled={!text.trim()} onClick={next}>Continue</button></div>
    </div>;
  }

  const { program, missing } = note;
  const gear = availableEquipment(program, profile.equipment), flipped = (item: string) => switched.includes(item);
  const tools = gear.tools.filter(item => !flipped(item)), benchFits = tools.some(item => item === 'Dumbbells' || item === 'Barbell'), bench = benchFits && gear.bench !== flipped(BENCH);
  const schedule = (profile.days ?? []).map(name => weekdayLong.findIndex(day => day.toLowerCase() === name.trim().toLowerCase())).filter(day => day >= 0).sort((a, b) => a - b);
  const { additions, newDays } = completeNotes(program, missing, {
    tools, bench, conditions: [...(profile.conditions ?? []), ...(profile.injuries ?? [])], scheduleDays: schedule.length || 7,
    // Hard sets past this mostly add fatigue; less for people who are older, very young or new to training.
    mostSets: ctx.age < 18 || ctx.age >= 60 ? 18 : /^(Sedentary|Light)$/.test(ctx.activity) ? 20 : 24,
    setsFor: item => suggestFor(item, ctx).sets,
  });
  const chosen = additions.filter(item => !skipped.includes(item.id));
  // The rest set in Training preference stays; without one, imported exercises get the same rest rule as every other plan.
  const rested = (row: ProgramExercise) => { const hint = suggestFor(row, ctx), rest = profile.restSeconds; return { ...row, restSets: rest || hint.restSets, restNext: rest ? rest + 60 : hint.restNext }; };
  const full = withAdditions(program, chosen, newDays, () => newId('day'), item => { const { sets, reps, weight, unit, restSets, restNext } = suggestFor(item, ctx); return { sets, reps, unit, restSets, restNext, ...(weight === undefined ? {} : { weight }) }; }, schedule);
  const done = { ...full, days: full.days.map(day => ({ ...day, exercises: day.exercises.map(rested) })) };
  const minutes = done.days.map(day => sessionMinutes(day.exercises)), longer = longerDuration(Math.max(...minutes), profile.duration);
  const about = (match: (day: SavedProgram['days'][number]) => boolean) => { const index = done.days.findIndex(match); return index < 0 ? '' : ` · ${minutes[index]} min`; };
  const days = [
    ...program.days.map(day => ({ key: day.id, title: day.title, detail: `${day.exercises.length} in your notes${about(item => item.id === day.id)}` })),
    ...newDays.map(title => ({ key: newDay(title), title, detail: `New day${about(item => item.title === title && !program.days.some(day => day.id === item.id))}` })),
  ].map(day => ({ ...day, rows: additions.filter(item => item.day === day.key) })).filter(day => day.rows.length);
  const finish = () => { const program = { ...done, days: done.days.map(day => ({ ...day, id: day.id.startsWith('note_') ? newId('day') : day.id })) }; onReady(library ? linkToLibrary(program, library) : program); };
  const named = program.days.flatMap(day => day.exercises), shown = library ? named.filter(row => library.find(row.name, row.equipment)).length : 0;

  return <div className="k-enter">
    <PageBar title="Complete your program" backLabel="Back to your notes" onBack={() => setStep('paste')}/>
    {shown > 0 && <p className="lx-found" role="status"><Icon name="check-circle" size={18}/>{shown === named.length ? `Demos found for all ${shown}` : `Demos found for ${shown} of ${named.length}`}</p>}
    {gear.tools.length > 0 && <section className={shown > 0 ? 'k-block' : undefined} aria-labelledby="lx-tools">
      <div className="k-head"><h2 id="lx-tools">Your equipment</h2>{gear.fullGym && <span>Full gym</span>}</div>
      <div className="k-chips" role="group" aria-labelledby="lx-tools">
        {gear.tools.map(item => <button type="button" className="k-chip" key={item} aria-pressed={!flipped(item)} onClick={() => setSwitched(current => flip(current, item))}>{EQUIPMENT_CHOICES.find(choice => choice.value === item)?.label ?? item}</button>)}
        {benchFits && <button type="button" className="k-chip" aria-pressed={bench} onClick={() => setSwitched(current => flip(current, BENCH))}>{BENCH}</button>}
      </div>
    </section>}
    {days.length ? <section className="k-block" aria-labelledby="lx-add">
      <div className="k-head"><h2 id="lx-add">Suggested</h2><button type="button" className="k-text" onClick={() => setSkipped(chosen.length ? additions.map(item => item.id) : [])}>{chosen.length ? 'Clear all' : 'Select all'}</button></div>
      {days.map(day => <div key={day.key} role="group" aria-label={day.title}>
        <div className="lx-add-day"><h4>{day.title}</h4><span>{day.detail}</span></div>
        <div className="k-group lx-adds">{day.rows.map(row => { const hint = suggestFor(row, ctx); return <button type="button" className="k-row" key={row.id} aria-pressed={!skipped.includes(row.id)} onClick={() => setSkipped(current => flip(current, row.id))}>
          <span className="k-grow"><strong>{row.name}</strong><small>{row.head} · {`${hint.sets} × ${hint.reps}`.replaceAll(' ', '\u00a0')}</small></span><span className="k-tick is-square" aria-hidden="true"><Icon name="check" size={16}/></span>
        </button>; })}</div>
      </div>)}
    </section> : <p className="k-empty"><strong>Nothing to add</strong>Your notes already train every muscle well.</p>}
    {longer && <p className="k-notice lx-gap" role="status">Your longest workout takes about {Math.max(...minutes)} min. Your session length changes from {profile.duration || '45 min'} to {longer} when you use this program.</p>}
    <div className="k-dock"><button type="button" className="pq-button is-primary" onClick={finish}>{chosen.length ? `Add ${chosen.length} and review` : 'Review program'}</button></div>
  </div>;
}
