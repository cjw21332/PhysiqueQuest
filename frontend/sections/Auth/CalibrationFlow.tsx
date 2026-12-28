'use client';

import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import type { Profile } from '../Home/types';
import { formatPhoneNumber } from '../../lib/phoneFormatter';
import { normalizeTrainingDays, TRAINING_DAYS } from '../../lib/trainingDays';
import { calibrationDraftKey, readCalibrationDraft } from '../../lib/calibrationDraft';
import { areSuggestedDays, findSplit, sessionWord, splitFits, splitName, splitWeek, splitWeekdays } from '../../lib/trainingSplits';
import { goalPace } from '../../lib/goalProjection';
import { formatLocalDate } from '../../lib/localDate.mjs';
import PageBar from '../../components/PageBar';
import RulerPicker, { FEET, feetAndInches, switchUnit } from '../../components/RulerPicker';
import { Icon } from '../Home/icons';
import SplitPicker from './SplitPicker';
import { EXERCISES_PER_DURATION, EquipmentPicker, GoalPicker } from './SetupPickers';

type CalibrationData = {
  age: string;
  height: string;
  heightInches: string;
  heightUnit: 'cm' | 'ft & in.';
  weight: string;
  weightUnit: 'kg' | 'lbs';
  gender: string;
  chest: string;
  chestUnit: 'cm' | 'inch';
  waist: string;
  waistUnit: 'cm' | 'inch';
  arms: string;
  armsUnit: 'cm' | 'inch';
  activity: string;
  goal: string;
  targetWeight: string;
  targetDate: string;
  equipment: string[];
  days: string[];
  split: string;
  duration: string;
  conditions: string[];
  healthNotes: string;
  contactName: string;
  contactPhone: string;
  /** The question on screen, saved so an unfinished setup opens where it stopped. */
  question: string;
};

const initialData: CalibrationData = {
  age: '', height: '', heightInches: '', heightUnit: 'cm', weight: '', weightUnit: 'kg', gender: '', chest: '', chestUnit: 'cm', waist: '', waistUnit: 'cm', arms: '', armsUnit: 'cm', activity: '',
  goal: '', targetWeight: '', targetDate: '',
  equipment: [], days: [], split: '', duration: '',
  conditions: [], healthNotes: '', contactName: '', contactPhone: '', question: '',
};

const activityOptions = ['Sedentary', 'Light', 'Moderate', 'Active', 'Athlete'];
type Question = { id: string; /** Part of setup, 1 to 4, for drafts saved without a question. Health is asked before the split, so gentle splits can come first. */ step: number; title: string; lead?: string; /** What Skip empties. Only optional questions have it. */ skip?: Partial<CalibrationData> };
const QUESTIONS: Question[] = [
  { id: 'age', step: 1, title: 'How old are you?' },
  { id: 'gender', step: 1, title: 'What is your gender?' },
  { id: 'height', step: 1, title: 'How tall are you?' },
  { id: 'weight', step: 1, title: 'How much do you weigh?', lead: 'We use this to plan your food and workouts.' },
  { id: 'activity', step: 1, title: 'How active are you?' },
  { id: 'measurements', step: 1, title: 'Add your measurements?', lead: 'Optional. You can add them later.', skip: { chest: '', waist: '', arms: '' } },
  { id: 'goal', step: 2, title: 'What’s your main goal?', lead: 'You can change this anytime.' },
  { id: 'targets', step: 2, title: 'Do you have a target weight?', lead: 'Optional. Add a date to see your pace.', skip: { targetWeight: '', targetDate: '' } },
  { id: 'equipment', step: 3, title: 'What equipment can you use?' },
  { id: 'duration', step: 3, title: 'How long is a workout?' },
  { id: 'health', step: 4, title: 'Any health conditions?', lead: 'Optional. Your plan takes them into account.', skip: { conditions: [], healthNotes: '' } },
  { id: 'split', step: 3, title: 'How many days can you train?' },
  { id: 'days', step: 3, title: 'Which days?', lead: 'Change them if another day suits you better.' },
  { id: 'contact', step: 4, title: 'Emergency contact', lead: 'Optional. Add someone you trust.' },
];
const DAY_COUNTS = [2, 3, 4, 5, 6];
const legacyDays = (weekdays: number[]) => weekdays.map(index => TRAINING_DAYS[index].legacyId);
const conditionOptions = ['Knee injury', 'Lower back pain', 'Shoulder impingement', 'Hypertension', 'Asthma', 'Heart condition', 'None of these'];

export default function CalibrationFlow({ name, email, onComplete, submitError = '', pendingDraftKey, onBack }: {
  name: string;
  email: string;
  onComplete: (profile: Profile) => void | Promise<void>;
  submitError?: string;
  pendingDraftKey?: string;
  /** Back from the first question, while the account form is still there to return to. */
  onBack?: () => void;
}) {
  const [data, setData] = useState<CalibrationData>(initialData);
  const [error, setError] = useState('');
  const [ready, setReady] = useState(false);
  const [draftError, setDraftError] = useState(false);
  const [saving, setSaving] = useState(false);
  const submitting = useRef(false);
  const draftKey = useRef<string | null>(null);
  const scrollRef = useRef<HTMLFormElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    draftKey.current = pendingDraftKey || calibrationDraftKey();
    const draft = readCalibrationDraft(initialData, draftKey.current);
    if (draft) setData({ ...draft.data, question: QUESTIONS.find(item => item.id === draft.data.question && item.step === draft.step)?.id ?? QUESTIONS.find(item => item.step === draft.step)!.id });
    setReady(true);
  }, []);
  const index = Math.max(0, QUESTIONS.findIndex(item => item.id === data.question));
  const question = QUESTIONS[index], step = question.step;
  const show = (next: number, changes: Partial<CalibrationData> = {}) => { setError(''); setData(current => ({ ...current, ...changes, question: QUESTIONS[next].id })); };
  useEffect(() => {
    if (!ready) return;
    try {
      const key = draftKey.current;
      if (!key || key !== (pendingDraftKey || calibrationDraftKey())) throw new Error('Account changed');
      localStorage.setItem(key, JSON.stringify({ version: 1, data, step }));
      setDraftError(false);
    } catch { setDraftError(true); }
  }, [data, step, ready]);
  useEffect(() => { scrollRef.current?.scrollTo({ top: 0 }); if (ready) headingRef.current?.focus(); }, [question.id, ready]);
  // The message sits beside its field, which may be far from the Continue button.
  useEffect(() => { if (error) scrollRef.current?.querySelector('[role=alert]')?.scrollIntoView({ block: 'center' }); }, [error]);
  const bmi = useMemo(() => {
    const heightMeters = heightInMeters(data.height, data.heightInches, data.heightUnit);
    const weight = data.weightUnit === 'lbs' ? Number(data.weight) / 2.2046226218 : Number(data.weight);
    return heightMeters > 0 && weight > 0 ? (weight / (heightMeters * heightMeters)).toFixed(1) : '';
  }, [data.height, data.heightInches, data.heightUnit, data.weight, data.weightUnit]);

  const setField = <K extends keyof CalibrationData>(key: K, value: CalibrationData[K]) => {
    setData((current) => ({ ...current, [key]: value }));
    setError('');
  };


  const toggleCondition = (value: string) => setData((current) => {
    if (value === 'None of these') return { ...current, conditions: current.conditions.includes(value) ? [] : [value] };
    const conditions = current.conditions.filter((item) => item !== 'None of these');
    return { ...current, conditions: conditions.includes(value) ? conditions.filter((item) => item !== value) : [...conditions, value] };
  });

  const dayCount = data.days.length;
  const weekdays = TRAINING_DAYS.flatMap((day, index) => data.days.includes(day.legacyId) ? [index] : []);
  const split = findSplit(data.split);
  /** Chosen for another number of days. It stays until the person picks again, so nothing is dropped behind their back. */
  const staleSplit = split && !splitFits(data.split, dayCount) ? split : null;
  const week = split && !staleSplit ? splitWeek(split, weekdays) : null;
  const setDayCount = (count: number) => { setError(''); setData(current => current.days.length === count ? current : { ...current, days: legacyDays(splitWeekdays(splitFits(current.split, count) ? current.split : '', count)) }); };
  // A split moves the days to suit it, unless the person already picked their own.
  const chooseSplit = (id: string) => { setError(''); setData(current => ({ ...current, split: id, ...(areSuggestedDays(weekdays) && { days: legacyDays(splitWeekdays(id, dayCount)) }) })); };
  const toggleDay = (index: number) => {
    setError('');
    const dayId = TRAINING_DAYS[index].legacyId;
    setData(current => ({ ...current, days: current.days.includes(dayId) ? current.days.filter(day => day !== dayId) : [...current.days, dayId] }));
  };

  // Where each ruler starts. Pressing Continue without touching it accepts the number shown.
  const smaller = data.gender === 'Female';
  const start = { age: 25, height: data.heightUnit === 'cm' ? (smaller ? 160 : 170) : (smaller ? 63 : 67), weight: data.weightUnit === 'kg' ? (smaller ? 60 : 70) : (smaller ? 132 : 154) };

  async function submitStep(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!ready || submitting.current) return;
    if (!draftKey.current || draftKey.current !== (pendingDraftKey || calibrationDraftKey())) { setError('Your account or connection changed. Reopen registration to continue with the correct account.'); return; }
    setError('');
    const shown: Partial<CalibrationData> = question.id === 'age' && !data.age ? { age: String(start.age) }
      : question.id === 'weight' && !data.weight ? { weight: String(start.weight) }
      : question.id === 'height' && !data.height && !data.heightInches ? heightFields(String(start.height), data.heightUnit)
      : question.id === 'split' && staleSplit ? { split: '' } : {};
    const answered = () => {
      const { age: ageText, height, heightInches, weight } = { ...data, ...shown };
      if (question.id === 'age') { const age = Number(ageText); if (!age || age < 13 || age > 100) return 'Enter an age between 13 and 100.'; }
      if (question.id === 'height') {
        const heightCm = heightInMeters(height, heightInches, data.heightUnit) * 100;
        const partsValid = data.heightUnit === 'cm'
          ? height.trim() !== ''
          : height.trim() !== '' && Number(height) >= 2 && Number(height) <= 8 && Number(heightInches) >= 0 && Number(heightInches) < 12;
        if (!partsValid || !Number.isFinite(heightCm) || heightCm < 80 || heightCm > 250) return 'Enter a height between 80 and 250 cm (2 ft 7 in. to 8 ft 2 in.).';
      }
      if (question.id === 'weight') {
        const weightKg = data.weightUnit === 'lbs' ? Number(weight) / 2.2046226218 : Number(weight);
        if (!Number.isFinite(weightKg) || weightKg < 25 || weightKg > 350) return 'Enter a weight between 25 and 350 kg (55 to 772 lbs).';
      }
      if (question.id === 'gender' && !data.gender) return 'Select your gender.';
      if (question.id === 'activity' && !data.activity) return 'Select your activity level.';
      if (question.id === 'goal' && !data.goal) return 'Choose a primary training goal.';
      if (question.id === 'equipment' && !data.equipment.length) return 'Choose at least one available equipment option.';
      if (question.id === 'split' && !dayCount) return 'Choose how many days you can train.';
      if (question.id === 'days' && !dayCount) return 'Choose at least one training day.';
      if (question.id === 'duration' && !data.duration) return 'Choose a session duration.';
      return '';
    };
    const problem = answered();
    if (problem) { setError(problem); return; }
    if (question.id === 'days' && staleSplit) { show(QUESTIONS.findIndex(item => item.id === 'split')); return; }
    if (index < QUESTIONS.length - 1) { show(index + 1, shown); return; }
    if (Boolean(data.contactName.trim()) !== Boolean(data.contactPhone.trim())) {
      setError('Add both a contact name and mobile number, or leave both blank.');
      return;
    }

    const days = normalizeTrainingDays(data.days);
    submitting.current = true; setSaving(true);
    try { await onComplete({
      name: name.trim(), email: email.trim(), age: data.age, gender: data.gender,
      height: data.height, heightInches: data.heightInches, heightUnit: data.heightUnit,
      weight: data.weight, weightUnit: data.weightUnit,
      chest: data.chest, chestUnit: data.chestUnit,
      waist: data.waist, waistUnit: data.waistUnit,
      arms: data.arms, armsUnit: data.armsUnit,
      activity: data.activity,
      goal: data.goal, targetWeight: data.targetWeight, targetDate: data.targetDate,
      equipment: data.equipment, days, ...(data.split && !staleSplit && { split: data.split }),
      duration: data.duration, conditions: data.conditions, healthNotes: data.healthNotes.trim(),
      ...(data.contactName.trim() && { contactName: data.contactName.trim(), contactPhone: data.contactPhone.trim() }),
    }); } finally { submitting.current = false; setSaving(false); }
  }

  const unitMemory = useRef(new Map<string, [string, string]>());
  const setWeightUnit = (unit: string) => {
    if (unit === data.weightUnit) return;
    const convert = (value: number) => (unit === 'lbs' ? value * 2.2046226218 : value / 2.2046226218).toFixed(1);
    setField('weight', switchUnit(unitMemory.current, 'weight', data.weight, convert));
    setField('targetWeight', switchUnit(unitMemory.current, 'targetWeight', data.targetWeight, convert));
    setField('weightUnit', unit as CalibrationData['weightUnit']);
  };
  // In feet the ruler works in total inches; the profile keeps feet and inches apart.
  const heightValue = data.heightUnit === 'cm' ? data.height : data.height || data.heightInches ? String(Number((Number(data.height) * 12 + Number(data.heightInches)).toFixed(1))) : '';
  const setHeight = (value: string, unit = data.heightUnit) => { setError(''); setData(current => ({ ...current, ...heightFields(value, unit), heightUnit: unit })); };
  const setHeightUnit = (unit: string) => {
    if (unit !== data.heightUnit) setHeight(switchUnit(unitMemory.current, 'height', heightValue, value => (unit === 'cm' ? value * 2.54 : value / 2.54).toFixed(1)), unit as CalibrationData['heightUnit']);
  };
  const weightRuler = data.weightUnit === 'kg' ? { min: 25, max: 350, step: 0.1 } : { min: 55.2, max: 771.6, step: 0.2 };
  // The same limit as Goals: 1% of body weight a week (lib/goalProjection.ts). It warns; the choice stays with the person.
  const pace = goalPace(Number(data.weight), Number(data.targetWeight), data.targetDate, formatLocalDate());
  const amount = (value: number | null) => `${(value ?? 0).toFixed(1)} ${data.weightUnit}`;
  const invalid = error ? { 'aria-invalid': true, 'aria-describedby': 'setup-error' } as const : {};

  return (
    <section className="k-screen" aria-label={`Setup, question ${index + 1} of ${QUESTIONS.length}`}>
      <form className="k-scroll" ref={scrollRef} onSubmit={submitStep} aria-busy={saving}>
        <fieldset className="ob-form" disabled={!ready || saving}><div className="k-page ob-page">
          <PageBar onBack={index > 0 ? () => show(index - 1) : onBack} progress={{ value: (index + 1) / QUESTIONS.length * 100, label: `Question ${index + 1} of ${QUESTIONS.length}` }}>
            {question.skip && <button type="button" className="k-text" onClick={() => show(index + 1, question.skip)}>Skip</button>}
          </PageBar>
          <h1 className="k-big" ref={headingRef} tabIndex={-1}>{question.title}</h1>
          {question.lead && <p className="k-lead">{question.lead}</p>}

          <div className="ob-answer k-enter" key={question.id}>
            {question.id === 'age' && <RulerPicker disabled={saving} label="Age" unit="years" value={data.age} min={13} max={100} step={1} start={start.age} onChange={value => setField('age', value)} {...invalid}/>}

            {question.id === 'gender' && <Options label="Gender" options={['Male', 'Female', 'Other']} value={data.gender} onChange={value => setField('gender', value)}/>}

            {question.id === 'height' && <>
              <RulerPicker disabled={saving} label="Height" unit={data.heightUnit} value={heightValue} {...(data.heightUnit === 'cm' ? { min: 80, max: 250 } : { min: 32, max: 98 })} step={1} start={start.height} onChange={setHeight} {...invalid}/>
              <Units label="Height unit" options={['cm', FEET]} value={data.heightUnit} onChange={setHeightUnit}/>
            </>}

            {question.id === 'weight' && <>
              <RulerPicker disabled={saving} label="Weight" unit={data.weightUnit} value={data.weight} {...weightRuler} start={start.weight} onChange={value => setField('weight', value)} {...invalid}/>
              <Units label="Weight unit" options={['kg', 'lbs']} value={data.weightUnit} onChange={setWeightUnit}/>
              {bmi && <p className="k-note">BMI {bmi}</p>}
            </>}

            {question.id === 'activity' && <Options label="Activity level" options={activityOptions} value={data.activity} detail={activityDescription} onChange={value => setField('activity', value)}/>}

            {question.id === 'measurements' && (['Chest', 'Waist', 'Arms'] as const).map((label) => {
              const key = label.toLowerCase() as 'chest' | 'waist' | 'arms';
              const unitKey = `${key}Unit` as 'chestUnit' | 'waistUnit' | 'armsUnit';
              const currentUnit = data[unitKey];
              return <UnitNumberField
                key={key}
                label={label}
                value={data[key]}
                unit={currentUnit}
                units={['cm', 'inch']}
                min={1}
                max={currentUnit === 'cm' ? (key === 'arms' ? 150 : 250) : (key === 'arms' ? 59 : 98)}
                step="0.1"
                onChange={(value) => setField(key, value)}
                onUnitChange={(unit) => {
                  const factor = unit === 'inch' ? 1 / 2.54 : 2.54;
                  setField(key, data[key] ? (Number(data[key]) * factor).toFixed(1) : '');
                  setField(unitKey, unit as CalibrationData['chestUnit']);
                }}
              />;
            })}

            {question.id === 'goal' && <GoalPicker value={data.goal} onChange={(goal) => setField('goal', goal)} />}

            {question.id === 'targets' && <>
              <RulerPicker disabled={saving} label="Target weight" unit={data.weightUnit} value={data.targetWeight} {...weightRuler} start={Number(data.weight) || start.weight} placeholder="–" onChange={value => setField('targetWeight', value)}/>
              <Units label="Weight unit" options={['kg', 'lbs']} value={data.weightUnit} onChange={setWeightUnit}/>
              <label className="k-field"><span className="k-label">Target date</span><input className="k-input" type="date" value={data.targetDate} onChange={(event) => setField('targetDate', event.target.value)} aria-label="Target date" /></label>
              {pace && pace.remaining > 0 && <p className={pace.fast || pace.past ? 'k-error' : 'k-note'} role="status">{pace.past ? 'This date has passed. Pick a later date.'
                : pace.fast ? `Too fast to be healthy: ${amount(pace.perWeek)} a week. Aim for ${amount(Number(data.weight) * .01)} a week or less, so pick a later date.`
                : `About ${amount(pace.perWeek)} a week.`}</p>}
            </>}

            {question.id === 'equipment' && <EquipmentPicker value={data.equipment} onChange={(equipment) => setField('equipment', equipment)} />}

            {question.id === 'days' && <>
              {staleSplit && <div className="k-notice" role="status"><p>{splitName(staleSplit)} does not fit {dayCount} {dayCount === 1 ? 'day' : 'days'}. Continue to pick another split.</p></div>}
              <div className="k-options" role="group" aria-label="Training days">
              {TRAINING_DAYS.map((day, dayIndex) => {
                const selected = data.days.includes(day.legacyId);
                return <button type="button" key={day.value} className="k-option ob-day" aria-pressed={selected} onClick={() => toggleDay(dayIndex)}><span className="k-grow"><strong>{day.value}</strong></span>{week && <span className="ob-session">{week[dayIndex] ? sessionWord(week[dayIndex].title) : 'Rest'}</span>}<span className="k-tick is-square" aria-hidden="true"><Icon name="check" size={16}/></span></button>;
              })}
            </div></>}

            {question.id === 'duration' && <Options label="Session duration" options={Object.keys(EXERCISES_PER_DURATION)} value={data.duration} detail={option => `About ${EXERCISES_PER_DURATION[option]} exercises`} onChange={value => setField('duration', value)}/>}

            {question.id === 'split' && <>
              <div className="sp-days" role="group" aria-label="Days a week">{DAY_COUNTS.map(count => <button type="button" key={count} aria-label={`${count} days`} aria-pressed={dayCount === count} onClick={() => setDayCount(count)}>{count}</button>)}</div>
              {staleSplit && <p className="k-note" role="status">{splitName(staleSplit)} does not fit {dayCount} {dayCount === 1 ? 'day' : 'days'}. Pick another split, or we choose for you.</p>}
              {dayCount > 0 && <SplitPicker bare movesDays dayCount={dayCount} days={data.days} value={data.split} onChange={chooseSplit} goal={data.goal} activity={data.activity} conditions={data.conditions}/>}
            </>}

            {question.id === 'health' && <>
              <div className="k-group">{conditionOptions.map((condition) => <label className="k-row f-check" key={condition}><input type="checkbox" checked={data.conditions.includes(condition)} onChange={() => toggleCondition(condition)} />{condition}</label>)}</div>
              {data.conditions.some(item => item === 'Heart condition' || item === 'Hypertension') && <div className="k-notice" role="note"><p>Get clearance from your doctor before starting. Your plan skips HIIT, sprints and max-effort work. Stop at once and seek help if you feel chest pain, severe breathlessness, dizziness or an irregular heartbeat.</p></div>}
              <label className="k-field"><span className="k-label">Health notes</span><textarea className="k-input" rows={3} value={data.healthNotes} onChange={(event) => setField('healthNotes', event.target.value)} maxLength={500} /></label>
            </>}

            {question.id === 'contact' && <>
              <label className="k-field"><span className="k-label">Name</span><input className="k-input" value={data.contactName} onChange={(event) => setField('contactName', event.target.value)} autoComplete="name" maxLength={100} /></label>
              <label className="k-field"><span className="k-label">Mobile number</span><input className="k-input" type="tel" value={data.contactPhone} onChange={(event) => setField('contactPhone', formatPhoneNumber(event.target.value))} autoComplete="tel" placeholder="0999 999 9999" maxLength={13} /></label>
              <div className="k-notice"><p>Saved privately with your profile. PhysiqueQuest does not currently send automatic alerts during manual workouts, and it is not an emergency service.</p></div>
            </>}

            {(error || submitError) && <p id="setup-error" className="k-error" role="alert">{error || submitError}</p>}
            {(!ready || draftError) && <p className={`k-notice ${draftError ? 'is-danger' : ''}`} role="status">{!ready ? 'Loading your progress…' : 'Progress could not be saved on this device. Keep this page open.'}</p>}
          </div>

          <div className="k-dock"><button className="pq-button is-primary" type="submit">{saving ? 'Saving profile…' : index < QUESTIONS.length - 1 ? 'Continue' : 'Save profile'}</button></div>
        </div></fieldset>
      </form>
    </section>
  );
}

function heightInMeters(height: string, inches: string, unit: CalibrationData['heightUnit']) {
  if (unit === 'cm') return Number(height) / 100;
  return (Number(height) * 12 + Number(inches || 0)) * 0.0254;
}

/** What the profile stores for a height: centimetres, or feet and inches. */
function heightFields(value: string, unit: CalibrationData['heightUnit']) {
  if (unit === 'cm' || !value) return { height: value, heightInches: '' };
  const { feet, inches } = feetAndInches(Number(value));
  return { height: String(feet), heightInches: String(inches) };
}

function Units({ label, options, value, onChange }: { label: string; options: string[]; value: string; onChange: (unit: string) => void }) {
  return <div className="k-seg" role="group" aria-label={label}>{options.map(option => <button type="button" key={option} aria-pressed={value === option} onClick={() => onChange(option)}>{option}</button>)}</div>;
}

function Options({ label, options, value, detail, onChange }: { label: string; options: string[]; value: string; detail?: (option: string) => string; onChange: (value: string) => void }) {
  return <div className="k-options" role="group" aria-label={label}>{options.map(option => <button type="button" key={option} className="k-option" aria-pressed={value === option} onClick={() => onChange(option)}>
    <span className="k-grow"><strong>{option}</strong>{detail && <small>{detail(option)}</small>}</span>
    {value === option && <span className="k-tick" aria-hidden="true"><Icon name="check" size={16}/></span>}
  </button>)}</div>;
}

function UnitNumberField({ label, value, unit, units, min, max, step = '1', onChange, onUnitChange }: {
  label: string;
  value: string;
  unit: string;
  units: string[];
  min: number;
  max: number;
  step?: string;
  onChange: (value: string) => void;
  onUnitChange: (unit: string) => void;
}) {
  return <label className="k-field"><span className="k-label">{label}</span><div className="f-box"><input type="number" inputMode="decimal" value={value} min={min} max={max} step={step} onChange={(event) => onChange(event.target.value)} aria-label={label} /><select className="f-unit" aria-label={`${label} unit`} value={unit} onChange={(event) => onUnitChange(event.target.value)}>{units.map((option) => <option key={option} value={option}>{option}</option>)}</select></div></label>;
}

function activityDescription(activity: string) {
  if (activity === 'Sedentary') return 'Little or no regular exercise.';
  if (activity === 'Light') return '1 to 2 workouts a week with light movement.';
  if (activity === 'Active') return '5 to 6 workouts a week with regular movement.';
  if (activity === 'Athlete') return 'Frequent, high-intensity training.';
  return '3 to 4 workouts a week at a steady effort.';
}
