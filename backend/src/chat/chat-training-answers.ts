import { normalizeChatQuestion } from './chat-intent.js';

type Row = Record<string, unknown>;
const object = (value: unknown): Row => (value && typeof value === 'object' && !Array.isArray(value) ? value as Row : {});
const rows = (value: unknown): Row[] => (Array.isArray(value) ? value.map(object) : []);
const count = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : 0);

/** Same words as frontend/lib/formHistory.ts. */
export const LABELS: Record<string, string> = {
  depth: 'cut short', knee_valgus: 'knees in', knee_over_toe: 'knee far forward', body_line: 'hips out of line',
  spine_neutral: 'head or back out of line', torso_swing: 'body swinging', uneven_bar: 'bar tilting', tempo: 'rushed',
};
const EXERCISE = /\b(?:squats?|deadlifts?|press(?:es)?|bench|rows?|curls?|raises?|pull ?ups?|chin ?ups?|push ?ups?|lunges?|planks?|dips?|fly|flyes|flies|extensions?|crunch(?:es)?|sit ?ups?|shrugs?|thrusts?|bridges?|pull ?downs?|push ?downs?|kickbacks?|pullovers?)\b/g;
const FORM = /\b(?:form|technique|clean reps?|cut short|half reps?|mistakes?|doing wrong)\b/;
const ASKS = /\b(?:how (?:was|were|is|are|did|good|clean|many)|what (?:was|were|is|did|went)|did i|was my|were my|is my|are my|should i|can i|am i|any)\b/;
const WEIGHT = /\b(?:should|can|ready)\b.*\b(?:add|increase|more|heavier|go up|raise the)\b.*\b(?:weight|load|kg|kilos?|lbs?|pounds?|heavier)\b|\b(?:go|lift|train) heavier\b/;
/** Teaching and app questions keep their own answers: "how do I improve my squat form", "how does the form check work". */
const NOT_RECORDS = /\bhow (?:do|does|can|should|to)\b|\bwhat is (?:a|an|good|proper|correct)\b|\b(?:tips?|teach|explain|learn|page|screen|button|camera|record|personal best|best lift|max|measure\w*|when|last time|ever|times|heaviest|most|weeks?|months?|years?|progress\w*|improv\w*|stronger|stuck|plateau\w*|stall\w*|deload\w*)\b/;

const plain = (value: string) => value.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const stem = (word: string) => word.replace(/(press|crunch)es$/, '$1').replace(/^fl(?:yes|ies)$/, 'fly').replace(/([^s])s$/, '$1');
/** "Pull-ups", "pull ups" and "pullup" are one word here. */
export const words = (value: string) => plain(value).replace(/\b(pull|push|chin|sit) (ups?|downs?)\b/g, '$1$2').split(' ').map(stem).filter(Boolean);

function subject(question: string) {
  const normalized = plain(normalizeChatQuestion(question));
  // A follow-up arrives with the question before it; what it names itself wins.
  const latest = normalized.split(' follow up ').at(-1)!, found = latest.match(EXERCISE) ?? normalized.match(EXERCISE) ?? [];
  return { text: normalized, latest, nouns: [...new Set(found.flatMap(words))] };
}

/** Questions about the person's own sets or form, such as "How was my squat today?". */
export function asksAboutTraining(question: string) {
  const { text, latest, nouns } = subject(question);
  if (NOT_RECORDS.test(latest) && !WEIGHT.test(latest)) return false;
  return /\b(?:my|i)\b/.test(text) && ASKS.test(text) && (nouns.length > 0 || FORM.test(text));
}

export type Seen = { reps: number; clean: number; issues: Record<string, number> };
/** What the camera saw. Sets whose count the user corrected by more than one rep are left out: the reps they name are unreliable. */
export function formOf(sets: Row[]): Seen {
  const seen: Seen = { reps: 0, clean: 0, issues: {} };
  for (const set of sets) {
    if (!set.form || Math.abs((typeof set.detectedReps === 'number' ? set.detectedReps : count(set.reps)) - count(set.reps)) > 1) continue;
    const form = object(set.form), short = count(form.short);
    seen.reps += count(form.full) + short; seen.clean += count(form.clean);
    if (short) seen.issues.depth = (seen.issues.depth ?? 0) + short;
    for (const row of rows(form.flagged)) for (const id of Array.isArray(row.issues) ? row.issues : []) if (typeof id === 'string' && id !== 'depth' && id in LABELS) seen.issues[id] = (seen.issues[id] ?? 0) + 1;
  }
  return seen;
}
const reps = (n: number) => `${n} ${n === 1 ? 'rep' : 'reps'}`;
export const describeForm = ({ reps: total, clean, issues }: Seen) => {
  const top = Object.entries(issues).sort(([, a], [, b]) => b - a).slice(0, 3).map(([id, n]) => `${LABELS[id]} (${reps(n)})`);
  return `${clean} of ${total} reps clean.${top.length ? ` To work on: ${top.join(', ')}.` : ' The camera saw nothing to fix.'}`;
};
const describeSet = (set: Row) => {
  const work = count(set.durationSeconds) && !count(set.reps) ? `${count(set.durationSeconds)} s` : reps(count(set.reps));
  return typeof set.loadValue === 'number' && set.loadUnit ? `${work} at ${Number(set.loadValue.toFixed(2))} ${String(set.loadUnit)}` : count(set.loadKg) ? `${work} at ${Number(count(set.loadKg).toFixed(2))} kg` : work;
};
const ESTIMATE = 'Form notes are camera estimates, so treat them as hints.';

/** An exact answer from saved workouts, or a plain statement that nothing was saved. Nothing here is generated by a model. */
export function trainingAnswer(question: string, source: unknown): string | undefined {
  if (!asksAboutTraining(question)) return undefined;
  const { latest, text, nouns } = subject(question), data = object(source), today = typeof data.today === 'string' ? data.today : '';
  const shift = (days: number) => new Date(Date.parse(`${today}T12:00:00Z`) - days * 86400000).toISOString().slice(0, 10);
  const when = `${latest} ${text}`, wanted = !today ? '' : /\btoday\b/.test(when) ? today : /\byesterday\b/.test(when) ? shift(1) : '';
  const working = (session: Row) => rows(session.completedSets).filter(set => set.setType !== 'warmup');
  const sessions = [data.activeWorkout, ...(Array.isArray(data.sessions) ? data.sessions : [])].map(object).filter(session => typeof session.date === 'string' && working(session).length);
  const label = (date: unknown) => (date === today ? 'today' : today && date === shift(1) ? 'yesterday' : `on ${String(date)}`);
  const askedFor = wanted === today && wanted ? 'today' : wanted ? 'yesterday' : 'in the last 30 days';
  const names = (list: Row[]) => [...new Set(list.flatMap(session => working(session).flatMap(set => (typeof set.exercise === 'string' ? [set.exercise] : []))))];
  const inScope = wanted ? sessions.filter(session => session.date === wanted) : sessions;

  if (!nouns.length) {
    const session = inScope[0];
    if (!session) return `I couldn’t find a saved workout ${askedFor}, so I can’t say how your form was.`;
    const lines = names([session]).flatMap(name => { const seen = formOf(working(session).filter(set => set.exercise === name)); return seen.reps ? [`• ${name}: ${describeForm(seen)}`] : []; });
    return lines.length ? `Your form ${label(session.date)}:\n${lines.join('\n')}\n${ESTIMATE}` : `Your workout ${label(session.date)} has no camera form notes. Track a set with the camera to get them.`;
  }

  const asked = new Set(words(latest)), matches = names(inScope).filter(name => { const own = words(name); return nouns.every(noun => own.includes(noun)); });
  if (!matches.length) {
    const last = wanted ? sessions.find(session => names([session]).some(name => nouns.every(noun => words(name).includes(noun)))) : undefined;
    return `I couldn’t find a saved ${nouns.join(' ')} set ${askedFor}.${last ? ` The last one was ${label(last.date)}.` : ' Sets count once they are saved in Coach.'}`;
  }
  const score = (name: string) => words(name).filter(word => asked.has(word)).length, best = Math.max(...matches.map(score));
  const picked = matches.filter(name => score(name) === best);
  if (picked.length > 1) return `Which one do you mean?\n${picked.slice(0, 5).map(name => `• ${name}`).join('\n')}`;

  const [name] = picked, own = (session: Row) => working(session).filter(set => set.exercise === name);
  const session = inScope.find(item => own(item).length)!, sets = own(session), seen = formOf(sets);
  const lines = [`${name}, ${label(session.date)}: ${sets.length} ${sets.length === 1 ? 'set' : 'sets'}. ${sets.map(describeSet).join(', ')}.`];
  if (!seen.reps) lines.push('No camera form notes were saved for it, so I can’t comment on your form.');
  else {
    lines.push(`Form: ${describeForm(seen)}`);
    const before = sessions.slice(sessions.indexOf(session) + 1).map(item => ({ date: item.date, seen: formOf(own(item)) })).find(item => item.seen.reps);
    if (before) lines.push(`Before that, ${label(before.date)}: ${before.seen.clean} of ${before.seen.reps} clean.`);
  }
  if (WEIGHT.test(when)) {
    const bad = seen.reps - seen.clean;
    lines.push(!seen.reps ? 'Coach suggests more weight once you reach your target reps in every set.'
      // Same limit as formHold in frontend/lib/formHistory.ts.
      : bad >= 2 && bad / seen.reps > 0.2 ? 'I’d keep the same weight and make these reps clean first.'
        : 'Your form is not holding you back. Coach suggests more weight once you reach your target reps in every set.');
  }
  if (seen.reps) lines.push(ESTIMATE);
  return lines.join('\n');
}
