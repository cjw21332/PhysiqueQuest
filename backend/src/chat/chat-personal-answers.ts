import { foodKey, foodWords, libraryFoodByKey } from '../foodscan/services/food-library.js';
import { formulaRecommendation } from '../nutrition/dietary-formula.js';
import { shiftCalendarDate } from '../workouts/workout-contract.js';
import type { Calendar, ChatContextService, CheckIn, ContextSource, FoodNutrient, LoggedFood, LoggedSet, LoggedWorkout } from './chat-context.service.js';
import { nutritionPeriod, nutritionSelectedDate } from './chat-nutrition-period.js';
import { LABELS, formOf, words } from './chat-training-answers.js';
import { value as v, type PersonalQuery } from './chat-understanding.js';

/** "other" is English with ISO dates, ready to be translated. */
export type AnswerLanguage = 'en' | 'fil' | 'other';
/** Fixed text is shown as written and never sent to the translator. */
export type PersonalAnswer = { fixed?: boolean; text: string; source: { id: string; label: string } };
type Row = Record<string, any>;
type Range = { start: string; end: string; label: string };
const object = (value: unknown): Row => (value && typeof value === 'object' && !Array.isArray(value) ? value as Row : {});
const rows = (value: unknown): Row[] => (Array.isArray(value) ? value.map(object) : []);
const round = (value: number, places = 1) => Number(value.toFixed(places)).toLocaleString('en-US', { maximumFractionDigits: places });
const sum = <T>(list: T[], pick: (item: T) => number) => list.reduce((total, item) => total + pick(item), 0);
const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86400000);
const SOURCES = { food: { id: 'user-nutrition', label: 'Your saved nutrition' }, training: { id: 'user-workouts', label: 'Your saved workouts' }, progress: { id: 'user-progress', label: 'Your saved measurements' }, profile: { id: 'user-profile', label: 'Your saved profile' }, program: { id: 'user-program', label: 'Your saved Coach program' }, quests: { id: 'user-activity', label: 'Your Quests summary' } };
const UNIT: Record<FoodNutrient, string> = { calories: 'kcal', protein: 'g', carbs: 'g', fat: 'g', fiber: 'g', sugars: 'g', sodium: 'mg', cholesterol: 'mg', saturatedFat: 'g' };
const NUTRIENT: Record<FoodNutrient, string> = { calories: 'Calories', protein: 'Protein', carbs: 'Carbs', fat: 'Fat', fiber: 'Fiber', sugars: 'Sugar', sodium: 'Sodium', cholesterol: 'Cholesterol', saturatedFat: 'Saturated fat' };
const MAIN: FoodNutrient[] = ['calories', 'protein', 'carbs', 'fat'];
const FIL_FORM: Record<string, string> = { depth: 'kulang sa lalim', knee_valgus: 'pumapasok ang tuhod', knee_over_toe: 'lumalampas ang tuhod', body_line: 'hindi pantay ang balakang', spine_neutral: 'hindi tuwid ang ulo o likod', torso_swing: 'umiindayog ang katawan', uneven_bar: 'tabingi ang bar', tempo: 'minamadali' };
const WEEKDAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
const FIL_WEEKDAYS = ['Lunes', 'Martes', 'Miyerkules', 'Huwebes', 'Biyernes', 'Sabado', 'Linggo'];
const LIST_LIMIT = 8;
const UNDER_18_METRICS = {
  en: 'Adult BMI and calorie formulas do not fit people under 18, so I will not compute yours. A doctor can check your growth with charts for your age.',
  fil: 'Hindi angkop sa wala pang 18 ang pang-adult na BMI at calorie formula, kaya hindi ko kukuwentahin ang sa iyo. Masusuri ng doktor ang paglaki mo gamit ang chart para sa edad mo.',
};

/** Foods sharing every word asked for, tried as written, in English, and under the library's own name. */
export function matchFoods(meals: LoggedFood[], names: (string | null | undefined)[]): LoggedFood[] {
  const known = (name: string) => libraryFoodByKey(foodKey(name))?.description ?? '';
  const wanted = names.flatMap(name => (name ? [name, known(name)] : [])).map(foodWords).filter(list => list.length);
  const seen = new Map<string, boolean>();
  return meals.filter(meal => {
    const key = `${meal.name}\n${meal.otherName}`;
    if (!seen.has(key)) {
      const own = [meal.name, meal.otherName].flatMap(name => (name ? [name, known(name)] : [])).map(name => new Set(foodWords(name)));
      seen.set(key, wanted.some(list => own.some(set => list.every(word => set.has(word)))));
    }
    return seen.get(key);
  });
}

/** Exercise names holding every word asked for. The one named in full wins over its variations. */
export function matchExercises(all: string[], names: (string | null | undefined)[]): string[] {
  for (const name of names) {
    const wanted = name ? words(name) : [];
    if (!wanted.length) continue;
    const found = all.filter(item => { const own = words(item); return wanted.every(word => own.includes(word)); });
    const exact = found.filter(item => words(item).length === wanted.length);
    if (found.length) return exact.length ? exact : found;
  }
  return [];
}

const better = (a: LoggedSet, b: LoggedSet) => (b.loadKg - a.loadKg || b.reps - a.reps || b.seconds - a.seconds) < 0 ? a : b;
const best = (sets: LoggedSet[]) => sets.reduce(better);
/** Epley estimate, or plain reps for a bodyweight set. */
const strength = (set: LoggedSet) => (set.loadKg ? set.loadKg * (1 + Math.min(set.reps, 15) / 30) : set.reps || set.seconds);

/** Compares the last four weeks with the twelve before them. */
export function liftTrend(workouts: LoggedWorkout[], exercise: string, today: string) {
  const days = workouts.flatMap(workout => { const sets = workout.sets.filter(set => set.exercise === exercise && !set.warmup && (set.reps || set.seconds)); return sets.length ? [{ date: workout.date, top: sets.reduce((a, b) => (strength(b) > strength(a) ? b : a)), form: formOf(sets) }] : []; });
  const loaded = days.some(day => day.top.loadKg);
  const usable = loaded ? days.filter(day => day.top.loadKg) : days;
  const recentStart = shiftCalendarDate(today, -27), earlierStart = shiftCalendarDate(today, -111);
  const top = (list: typeof days) => (list.length ? list.reduce((a, b) => (strength(b.top) > strength(a.top) ? b : a)) : undefined);
  const recent = usable.filter(day => day.date >= recentStart), earlier = usable.filter(day => day.date < recentStart && day.date >= earlierStart);
  const now = top(recent), before = top(earlier);
  const change = now && before ? strength(now.top) / strength(before.top) - 1 : 0;
  const state: 'unknown' | 'up' | 'down' | 'flat' = !now || !before || recent.length + earlier.length < 4 ? 'unknown' : change >= 0.02 ? 'up' : change <= -0.03 ? 'down' : 'flat';
  const reps = sum(recent, day => day.form.reps), clean = sum(recent, day => day.form.clean);
  return { exercise, state, now, before, sessions: recent.length, total: usable.length, poorForm: reps >= 5 && clean / reps < 0.8 };
}

/** Runs the queries the understanding step named, for one signed-in user, and writes the answer from what it finds. */
export class PersonalAnswers {
  private readonly cache = new Map<string, Promise<any>>();
  private readonly today: string;
  private readonly timezone: string;
  constructor(private readonly records: ChatContextService, private readonly userId: string, private readonly language: AnswerLanguage, calendar: Calendar) { this.today = calendar.today; this.timezone = calendar.timezone; }

  async answer(queries: PersonalQuery[]): Promise<PersonalAnswer[]> {
    const unique = [...new Map(queries.map(query => [JSON.stringify(query), query])).values()];
    return Promise.all(unique.map(query => this.run(query)));
  }

  private once<T>(key: string, read: () => Promise<T>): Promise<T> {
    if (!this.cache.has(key)) this.cache.set(key, read());
    return this.cache.get(key)!;
  }
  private food() { return this.once('food', () => this.records.foodLog(this.userId, this.today)); }
  private training() { return this.once('training', () => this.records.trainingLog(this.userId, this.today, this.timezone)); }
  private body() { return this.once('body', () => this.records.body(this.userId)); }
  private checkIns(metric: string): Promise<CheckIn[]> { return this.once('progress ' + metric, () => this.records.checkIns(this.userId, metric, this.timezone)); }
  /** The bounded summaries that Home, Coach and Quests questions already use. */
  private async summary(question: string, id: string): Promise<Row> {
    const { sources } = await this.once(question, () => this.records.build(this.userId, question, true, undefined, this.timezone)) as { sources: ContextSource[] };
    return object(sources.find(source => source.id === id)?.data);
  }

  private say(english: string, filipino: string) { return this.language === 'fil' ? filipino : english; }
  private date(date: string) {
    return v(this.language === 'other' ? date : new Intl.DateTimeFormat(this.language === 'fil' ? 'fil-PH' : 'en-US', { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(date + 'T00:00:00Z')));
  }
  private ago(date: string) {
    const days = daysBetween(date, this.today);
    return days <= 0 ? this.say('today', 'ngayong araw') : days === 1 ? this.say('yesterday', 'kahapon') : this.say(`${v(days)} days ago`, `${v(days)} araw na ang nakalipas`);
  }
  private when(date: string) { return `${this.date(date)} (${this.ago(date)})`; }
  private times(count: number) { return this.say(`${v(count)} ${count === 1 ? 'time' : 'times'}`, `${v(count)} beses`); }
  private count(count: number, one: string, filipino: string) { return this.say(`${v(count)} ${one}${count === 1 ? '' : 's'}`, `${v(count)} ${filipino}`); }
  private set(set: LoggedSet) { const work = set.reps ? `${set.reps} ${set.reps === 1 ? 'rep' : 'reps'}` : `${set.seconds} s`; return v(set.load ? `${set.load} × ${work}` : work); }

  private range(query: PersonalQuery, fallback: 'today' | 'this_week' | 'all_time'): Range {
    const today = this.today, on = (start: string, end: string, english: string, filipino: string): Range => ({ start, end, label: this.say(english, filipino) });
    if (query.from || query.to) {
      const start = query.from ?? '0000-01-01', end = query.to ?? today;
      return start === end ? on(start, end, `on ${this.date(start)}`, `noong ${this.date(start)}`)
        : query.from ? on(start, end, `from ${this.date(start)} to ${this.date(end)}`, `mula ${this.date(start)} hanggang ${this.date(end)}`) : on(start, end, `up to ${this.date(end)}`, `hanggang ${this.date(end)}`);
    }
    const days = query.days ?? 7, period = query.period ?? (query.days ? 'past_days' : fallback);
    const labels: Partial<Record<typeof period, [string, string]>> = {
      this_week: ['this week', 'ngayong linggo'], last_week: ['last week', 'noong nakaraang linggo'], this_month: ['this month', 'ngayong buwan'], last_month: ['last month', 'noong nakaraang buwan'],
      this_year: ['this year', 'ngayong taon'], last_year: ['last year', 'noong nakaraang taon'], past_days: [`in the past ${v(days)} days`, `sa nakalipas na ${v(days)} araw`],
    };
    const label = labels[period];
    if (label) { const { start, end } = nutritionPeriod(period === 'past_days' ? `past ${days} days` : period.replace('_', ' '), today)!; return on(start, end, ...label); }
    if (period === 'all_time') return on('0000-01-01', today, 'in all your saved records', 'sa lahat ng naka-save mong records');
    if (period === 'today') return on(today, today, 'today', 'ngayong araw');
    if (period === 'yesterday') { const day = shiftCalendarDate(today, -1); return on(day, day, 'yesterday', 'kahapon'); }
    const day = period === 'days_ago' ? shiftCalendarDate(today, -days) : nutritionSelectedDate(`on ${period}`, today);
    return on(day, day, `on ${this.date(day)}`, `noong ${this.date(day)}`);
  }
  private readonly within = (range: Range) => (row: { date: string }) => row.date >= range.start && row.date <= range.end;
  private asked(query: PersonalQuery) { return v(query.name || query.englishName || ''); }
  private partial(log: { partial: boolean }) { return log.partial ? this.say('\nVery old records were not checked.', '\nHindi na nasuri ang napakalumang records.') : ''; }

  private async run(query: PersonalQuery): Promise<PersonalAnswer> {
    switch (query.kind) {
      case 'last_time_food': case 'food_history': return { source: SOURCES.food, text: await this.oneFood(query) };
      case 'foods_period': return { source: SOURCES.food, text: await this.foods(query) };
      case 'top_foods': return { source: SOURCES.food, text: await this.topFoods(query) };
      case 'nutrition_period': return { source: SOURCES.food, text: await this.nutrition(query) };
      case 'nutrition_remaining': return { source: SOURCES.food, text: await this.remaining() };
      case 'water': return { source: SOURCES.food, text: await this.water(query) };
      case 'targets': return { source: SOURCES.food, text: await this.targets() };
      case 'best_lift': return { source: SOURCES.training, text: await this.bestLift(query) };
      case 'exercise_history': return { source: SOURCES.training, text: await this.exercise(query) };
      case 'last_workout': return { source: SOURCES.training, text: await this.lastWorkout() };
      case 'workouts_period': return { source: SOURCES.training, text: await this.workouts(query) };
      case 'form_notes': return { source: SOURCES.training, text: await this.form(query) };
      case 'plateau': return { source: SOURCES.training, text: await this.plateau(query) };
      case 'body_progress': return { source: SOURCES.progress, text: await this.progress(query) };
      case 'body_metrics': { const minor = await this.isMinor(); return { source: SOURCES.profile, fixed: minor, text: minor ? this.say(UNDER_18_METRICS.en, UNDER_18_METRICS.fil) : await this.bodyMetrics(query) }; }
      case 'program': return { source: SOURCES.program, text: await this.program(query) };
      case 'quests': return { source: SOURCES.quests, text: await this.quests(query) };
    }
  }

  private async oneFood(query: PersonalQuery) {
    if (!query.name && !query.englishName) return this.say('Which food do you mean?', 'Aling pagkain ang tinutukoy mo?');
    const log = await this.food(), range = this.range(query, 'all_time'), all = matchFoods(log.meals, [query.name, query.englishName]), found = all.filter(this.within(range));
    if (!found.length) return (all.length
      ? this.say(`You have no saved ${this.asked(query)} ${range.label}. The last one was ${this.when(all[0].date)}.`, `Wala kang naka-save na ${this.asked(query)} ${range.label}. Ang huli ay noong ${this.when(all[0].date)}.`)
      : this.say(`I could not find ${this.asked(query)} in your saved meals. Only food you logged in Scan can be found.`, `Wala akong nakitang ${this.asked(query)} sa mga naka-save mong pagkain. Ang mga na-log mo lang sa Scan ang makikita ko.`)) + this.partial(log);
    const groups = new Map<string, LoggedFood[]>();
    for (const meal of found) { const key = foodKey(meal.name ?? meal.otherName ?? ''); groups.set(key, [...(groups.get(key) ?? []), meal]); }
    const name = (meal: LoggedFood) => v(meal.name ?? meal.otherName);
    if (query.kind === 'last_time_food') {
      const meal = found[0], at = meal.meal ? this.say(`, for ${v(meal.meal)}`, `, para sa ${v(meal.meal)}`) : '';
      const others = [...groups.values()].slice(1, 6).map(list => `• ${name(list[0])}: ${this.when(list[0].date)}`);
      return this.say(`You last logged ${name(meal)} on ${this.when(meal.date)}${at}. You have logged it ${this.times(groups.values().next().value!.length)}.`, `Huli mong na-log ang ${name(meal)} noong ${this.when(meal.date)}${at}. ${this.times(groups.values().next().value!.length)} mo na itong na-log.`)
        + (others.length ? this.say('\nOther matches:\n', '\nIba pang tumugma:\n') + others.join('\n') : '') + this.partial(log);
    }
    const dates = [...new Set(found.map(meal => meal.date))], known = found.filter(meal => meal.calories !== null);
    return [
      this.say(`You logged ${this.asked(query)} ${this.times(found.length)} ${range.label}.`, `Na-log mo ang ${this.asked(query)} nang ${this.times(found.length)} ${range.label}.`),
      this.say(`Latest: ${dates.slice(0, LIST_LIMIT).map(date => this.date(date)).join('; ')}.`, `Pinakabago: ${dates.slice(0, LIST_LIMIT).map(date => this.date(date)).join('; ')}.`),
      ...(groups.size > 1 ? [this.say('Counted as: ', 'Kasama rito: ') + [...groups.values()].slice(0, LIST_LIMIT).map(list => `${name(list[0])} (${v(list.length)})`).join('; ') + '.'] : []),
      ...(known.length ? [this.say(`Average per entry: ${v(round(sum(known, meal => meal.calories!) / known.length, 0) + ' kcal')}.`, `Average bawat entry: ${v(round(sum(known, meal => meal.calories!) / known.length, 0) + ' kcal')}.`)] : []),
    ].join('\n') + this.partial(log);
  }

  private async foods(query: PersonalQuery) {
    const range = this.range(query, 'today'), log = await this.food();
    const found = log.meals.filter(this.within(range)).filter(meal => !query.meal || meal.meal?.toLowerCase() === query.meal), slot = query.meal ? ` (${v(query.meal)})` : '';
    if (!found.length) return this.say(`You have no saved food ${range.label}${slot}. Food you did not log cannot be seen.`, `Wala kang naka-save na pagkain ${range.label}${slot}. Hindi ko makikita ang hindi mo na-log.`);
    const many = range.start !== range.end, known = found.filter(meal => meal.calories !== null), shown = found.slice(0, 15);
    const lines = shown.map(meal => `• ${meal.name ? v(meal.name) : this.say('unnamed food', 'walang pangalan')}${meal.calories === null ? '' : `, ${v(round(meal.calories, 0) + ' kcal')}`}${many ? `, ${this.date(meal.date)}` : ''}`);
    return this.say(`You logged ${this.count(found.length, 'food', 'pagkain')} ${range.label}${slot}:`, `Nag-log ka ng ${this.count(found.length, 'food', 'pagkain')} ${range.label}${slot}:`) + '\n' + lines.join('\n')
      + (found.length > shown.length ? this.say(`\nand ${v(found.length - shown.length)} more.`, `\nat ${v(found.length - shown.length)} pa.`) : '')
      + (known.length ? this.say(`\nTotal: ${v(round(sum(known, meal => meal.calories!), 0) + ' kcal')}.`, `\nKabuuan: ${v(round(sum(known, meal => meal.calories!), 0) + ' kcal')}.`) : '');
  }

  private async topFoods(query: PersonalQuery) {
    const range = this.range(query, 'all_time'), found = (await this.food()).meals.filter(this.within(range)).filter(meal => meal.name);
    const nutrient = query.metric && query.metric in UNIT ? query.metric as FoodNutrient : undefined;
    const groups = new Map<string, LoggedFood[]>();
    for (const meal of found) { const key = foodKey(meal.name!) || meal.name!; groups.set(key, [...(groups.get(key) ?? []), meal]); }
    const lines = nutrient
      ? [...groups.values()].flatMap(list => { const known = list.filter(meal => meal[nutrient] !== null); return known.length ? [known.reduce((a, b) => (b[nutrient]! > a[nutrient]! ? b : a))] : []; }).sort((a, b) => b[nutrient]! - a[nutrient]!).slice(0, 5).map(meal => `• ${v(meal.name)}: ${v(round(meal[nutrient]!) + ' ' + UNIT[nutrient])}`)
      : [...groups.values()].sort((a, b) => b.length - a.length).slice(0, 5).map(list => `• ${v(list[0].name)}: ${this.times(list.length)}`);
    if (!lines.length) return this.say(`I found no saved food for that ${range.label}.`, `Wala akong nakitang naka-save na pagkain para diyan ${range.label}.`);
    return (nutrient ? this.say(`Your logged foods highest in ${NUTRIENT[nutrient].toLowerCase()} ${range.label}, per entry:`, `Mga na-log mong pagkain na pinakamataas sa ${NUTRIENT[nutrient].toLowerCase()} ${range.label}, bawat entry:`)
      : this.say(`Foods you logged most often ${range.label}:`, `Mga pagkaing pinakamadalas mong na-log ${range.label}:`)) + '\n' + lines.join('\n');
  }

  private async nutrition(query: PersonalQuery) {
    const range = this.range(query, 'today'), found = (await this.food()).meals.filter(this.within(range)).filter(meal => !query.meal || meal.meal?.toLowerCase() === query.meal);
    if (!found.length) return this.say(`You have no saved food ${range.label}, so I cannot total your intake.`, `Wala kang naka-save na pagkain ${range.label}, kaya hindi ko matotal ang nakain mo.`);
    const days = new Set(found.map(meal => meal.date)).size, wanted = query.metric && query.metric in UNIT ? [query.metric as FoodNutrient] : MAIN;
    const lines = wanted.map(nutrient => {
      const known = found.filter(meal => meal[nutrient] !== null), total = sum(known, meal => meal[nutrient]!), missing = found.length - known.length;
      if (!known.length) return this.say(`• ${NUTRIENT[nutrient]}: not saved for these foods`, `• ${NUTRIENT[nutrient]}: walang naka-save na value sa mga pagkaing ito`);
      return `• ${NUTRIENT[nutrient]}: ${v(`${round(total)} ${UNIT[nutrient]}`)}` + (days > 1 ? this.say(`, average ${v(`${round(total / days)} ${UNIT[nutrient]}`)} per logged day`, `, average na ${v(`${round(total / days)} ${UNIT[nutrient]}`)} bawat araw na may log`) : '')
        + (missing ? this.say(` (${v(missing)} entries have no value)`, ` (${v(missing)} entry ang walang value)`) : '');
    });
    return this.say(`Logged intake ${range.label}:`, `Na-log mong nakain ${range.label}:`) + '\n' + lines.join('\n') + (days > 1 || range.start !== range.end ? this.say(`\nBased on ${this.count(days, 'day', 'araw')} with food logs.`, `\nBatay sa ${this.count(days, 'day', 'araw')} na may food log.`) : '');
  }

  private async plan() {
    const [nutrition, settings] = await Promise.all([this.summary('What are my dietary plan macros?', 'user-nutrition'), this.summary('What are my saved nutrition settings calorie and macro targets?', 'user-settings')]);
    const plan = object(nutrition.dietaryPlan), grams = object(plan.macroTargetsGrams), saved = object(settings.nutritionTargets);
    const target = nutrition.dietaryPlan ? { calories: plan.calories, protein: grams.protein, carbs: grams.carbs, fat: grams.fat } : { calories: saved.calories, protein: saved.protein, carbs: saved.carbs, fat: saved.fats };
    return { target: target as Record<string, number | null | undefined>, goal: plan.goal as string | undefined };
  }

  private async targets() {
    const [{ target, goal }, body] = await Promise.all([this.plan(), this.body()]);
    const lines = MAIN.filter(metric => typeof target[metric] === 'number').map(metric => `• ${NUTRIENT[metric]}: ${v(`${round(target[metric]!, 0)} ${UNIT[metric]}`)}${this.say(' a day', ' bawat araw')}`);
    if (goal) lines.push(this.say(`• Diet goal: ${v(goal)}`, `• Goal sa diet: ${v(goal)}`));
    if (body.goal) lines.push(this.say(`• Fitness goal: ${v(body.goal)}`, `• Fitness goal: ${v(body.goal)}`));
    if (body.targetWeight) lines.push(`• Target weight: ${v(`${body.targetWeight} ${body.weightUnit}`)}`);
    return lines.length ? this.say('Your saved targets:', 'Mga naka-save mong target:') + '\n' + lines.join('\n') : this.say('You have no saved targets yet. Set them in Scan, under My Dietary Plan.', 'Wala ka pang naka-save na target. I-set ito sa Scan, sa My Dietary Plan.');
  }

  private async remaining() {
    const [{ target }, { meals }] = await Promise.all([this.plan(), this.food()]), eaten = meals.filter(meal => meal.date === this.today);
    const lines = MAIN.flatMap(metric => {
      if (typeof target[metric] !== 'number' || eaten.some(meal => meal[metric] === null)) return [];
      const left = target[metric]! - sum(eaten, meal => meal[metric]!), amount = v(`${round(Math.abs(left))} ${UNIT[metric]}`);
      return [`• ${NUTRIENT[metric]}: ${left >= 0 ? this.say(`${amount} left`, `${amount} pa ang natitira`) : this.say(`${amount} over`, `sobra ng ${amount}`)}${this.say(' of ', ' sa target na ')}${v(`${round(target[metric]!, 0)} ${UNIT[metric]}`)}`];
    });
    return lines.length ? this.say('Today, against your saved target:', 'Ngayong araw, kumpara sa naka-save mong target:') + '\n' + lines.join('\n') : this.say('I cannot work out what is left: a saved target or a food value is missing.', 'Hindi ko makuwenta ang natitira: may kulang na target o value ng pagkain.');
  }

  private async water(query: PersonalQuery) {
    const range = this.range(query, 'today'), found = (await this.food()).water.filter(this.within(range)), total = sum(found, row => row.glasses);
    if (!found.length) return this.say(`You have no saved water ${range.label}.`, `Wala kang naka-save na tubig ${range.label}.`);
    return this.say(`You logged ${v(total)} ${total === 1 ? 'glass' : 'glasses'} of water ${range.label}.`, `Nakapag-log ka ng ${v(total)} baso ng tubig ${range.label}.`)
      + (found.length > 1 ? this.say(` That is ${v(round(total / found.length))} a day on average, over ${v(found.length)} logged days.`, ` Average na ${v(round(total / found.length))} baso bawat araw, sa ${v(found.length)} araw na may log.`) : '');
  }

  private pick(workouts: LoggedWorkout[], query: PersonalQuery) { return matchExercises([...new Set(workouts.flatMap(workout => workout.sets.map(set => set.exercise)))], [query.name, query.englishName]); }
  private noExercise(query: PersonalQuery) { return this.say(`I could not find ${this.asked(query)} in your saved workouts. Sets count once they are saved in Coach.`, `Wala akong nakitang ${this.asked(query)} sa mga naka-save mong workout. Kasama lang ang mga set na na-save sa Coach.`); }

  private async bestLift(query: PersonalQuery) {
    const log = await this.training(), range = this.range(query, 'all_time'), named = Boolean(query.name || query.englishName), workouts = log.workouts.filter(this.within(range));
    const records = new Map<string, { set: LoggedSet; date: string; count: number }>();
    for (const workout of workouts) for (const set of workout.sets) {
      if (!set.reps && !set.seconds) continue;
      const old = records.get(set.exercise);
      records.set(set.exercise, old ? { ...(better(set, old.set) === set ? { set, date: workout.date } : old), count: old.count + 1 } : { set, date: workout.date, count: 1 });
    }
    const matches = named ? this.pick(workouts, query).filter(name => records.has(name)) : [...records.keys()].sort((a, b) => records.get(b)!.count - records.get(a)!.count);
    if (named && !matches.length) {
      // Bench can also be typed in by hand on the Progress page.
      const checks = words(query.englishName || query.name || '').includes('bench') ? (await this.checkIns('benchPress')).filter(this.within(range)) : [];
      if (!checks.length) return this.noExercise(query) + this.partial(log);
      const top = checks.reduce((a, b) => (b.value * (b.unit === 'lb' ? 0.4536 : 1) > a.value * (a.unit === 'lb' ? 0.4536 : 1) ? b : a));
      return this.say(`Your best saved bench press check-in is ${v(`${top.value} ${top.unit}`)}, on ${this.when(top.date)}.`, `Ang pinakamataas mong naka-save na bench press check-in ay ${v(`${top.value} ${top.unit}`)}, noong ${this.when(top.date)}.`);
    }
    if (!matches.length) return this.say(`You have no saved sets ${range.label}.`, `Wala kang naka-save na set ${range.label}.`);
    if (matches.length === 1) { const { set, date } = records.get(matches[0])!; return this.say(`Your best ${v(matches[0])} is ${this.set(set)}, on ${this.when(date)}.`, `Ang best mo sa ${v(matches[0])} ay ${this.set(set)}, noong ${this.when(date)}.`) + this.partial(log); }
    return this.say(named ? `${v(matches.length)} exercises match. Your best for each:` : 'Your best sets:', named ? `${v(matches.length)} exercise ang tumugma. Best mo sa bawat isa:` : 'Mga best set mo:') + '\n'
      + matches.slice(0, 10).map(name => { const { set, date } = records.get(name)!; return `• ${v(name)}: ${this.set(set)}, ${this.date(date)}`; }).join('\n') + this.partial(log);
  }

  private async exercise(query: PersonalQuery) {
    if (!query.name && !query.englishName) return this.workouts(query);
    const log = await this.training(), range = this.range(query, 'all_time'), names = this.pick(log.workouts, query);
    if (!names.length) return this.noExercise(query) + this.partial(log);
    return names.slice(0, 4).map(name => {
      const all = log.workouts.flatMap(workout => { const sets = workout.sets.filter(set => set.exercise === name && !set.warmup); return sets.length ? [{ date: workout.date, sets }] : []; }), found = all.filter(this.within(range));
      if (!found.length) return all.length ? this.say(`You have no saved ${v(name)} ${range.label}. The last one was ${this.when(all[0].date)}.`, `Wala kang naka-save na ${v(name)} ${range.label}. Ang huli ay noong ${this.when(all[0].date)}.`) : this.noExercise(query);
      return this.say(`${v(name)}: ${this.count(new Set(found.map(item => item.date)).size, 'day', 'araw')} ${range.label}. Last time was ${this.when(found[0].date)}: ${found[0].sets.map(set => this.set(set)).join(', ')}.`, `${v(name)}: ${this.count(new Set(found.map(item => item.date)).size, 'day', 'araw')} ${range.label}. Ang huli ay noong ${this.when(found[0].date)}: ${found[0].sets.map(set => this.set(set)).join(', ')}.`)
        + (found.length > 1 ? this.say('\nBefore that, best set of each day:\n', '\nBago iyon, best set bawat araw:\n') + found.slice(1, 5).map(item => `• ${this.date(item.date)}: ${this.set(best(item.sets))}`).join('\n') : '');
    }).join('\n\n') + this.partial(log);
  }

  private async lastWorkout() {
    const { workouts } = await this.training(), workout = workouts.find(item => item.sets.length) ?? workouts[0];
    if (!workout) return this.say('You have no saved completed workout yet.', 'Wala ka pang naka-save na natapos na workout.');
    const lines = [...new Set(workout.sets.map(set => set.exercise))].map(name => { const sets = workout.sets.filter(set => set.exercise === name); return `• ${v(name)}: ${this.count(sets.length, 'set', 'set')}, best ${this.set(best(sets))}`; });
    return this.say(`Your last saved workout was on ${this.when(workout.date)}`, `Ang huli mong naka-save na workout ay noong ${this.when(workout.date)}`) + (workout.seconds >= 60 ? this.say(`, for ${v(round(workout.seconds / 60, 0))} minutes`, `, ${v(round(workout.seconds / 60, 0))} minuto`) : '') + (lines.length ? ':\n' + lines.join('\n') : '.');
  }

  private async workouts(query: PersonalQuery) {
    const log = await this.training(), range = this.range(query, 'this_week'), found = log.workouts.filter(workout => workout.counts).filter(this.within(range));
    if (!found.length) return this.say(`You have no saved workouts ${range.label}.`, `Wala kang naka-save na workout ${range.label}.`) + (log.workouts[0] ? this.say(` The last one was ${this.when(log.workouts[0].date)}.`, ` Ang huli ay noong ${this.when(log.workouts[0].date)}.`) : '');
    const sets = found.flatMap(workout => workout.sets.filter(set => !set.warmup)), volume = sum(sets, set => set.loadKg * set.reps), minutes = sum(found, workout => workout.seconds) / 60;
    return this.say(`You finished ${this.count(found.length, 'workout', 'workout')} ${range.label}, on ${this.count(new Set(found.map(workout => workout.date)).size, 'day', 'araw')}.`, `Nakatapos ka ng ${v(found.length)} workout ${range.label}, sa ${v(new Set(found.map(workout => workout.date)).size)} araw.`)
      + `\n• ${this.say('Working sets', 'Mga working set')}: ${v(sets.length)}\n• Reps: ${v(round(sum(sets, set => set.reps), 0))}`
      + (volume ? `\n• ${this.say('Total weight lifted', 'Kabuuang nabuhat')}: ${v(round(volume, 0) + ' kg')}` : '') + (minutes >= 1 ? `\n• ${this.say('Time in minutes', 'Oras sa minuto')}: ${v(round(minutes, 0))}` : '');
  }

  private async form(query: PersonalQuery) {
    const { workouts } = await this.training(), range = this.range(query, 'all_time'), named = Boolean(query.name || query.englishName), names = named ? this.pick(workouts, query) : [];
    if (named && !names.length) return this.noExercise(query);
    const days = workouts.filter(this.within(range)).map(workout => ({ date: workout.date, sets: workout.sets.filter(set => !set.warmup && set.form && (!named || names.includes(set.exercise))) })).filter(day => formOf(day.sets).reps);
    if (!days.length) return this.say(`I found no camera form notes ${range.label}. Track a set with the camera to get them.`, `Wala akong nakitang form notes mula sa camera ${range.label}. Mag-track ng set gamit ang camera para magkaroon.`);
    // Without a period, the newest day with notes is what "how is my form" means.
    const picked = query.period || query.from || query.days ? days : days.slice(0, 1), sets = picked.flatMap(day => day.sets);
    const lines = [...new Set(sets.map(set => set.exercise))].slice(0, 6).flatMap(name => {
      const seen = formOf(sets.filter(set => set.exercise === name)); if (!seen.reps) return [];
      const issues = Object.entries(seen.issues).sort(([, a], [, b]) => b - a).slice(0, 3).map(([id, count]) => `${this.say(LABELS[id], FIL_FORM[id])} (${v(count)})`);
      return [`• ${v(name)}: ${this.say(`${v(seen.clean)} of ${v(seen.reps)} reps clean.`, `${v(seen.clean)} sa ${v(seen.reps)} reps ang malinis.`)}${issues.length ? this.say(' To work on: ', ' Pagtuunan: ') + issues.join(', ') + '.' : ''}`];
    });
    return this.say(`Your form, ${picked.length > 1 ? range.label : this.when(picked[0].date)}:`, `Form mo, ${picked.length > 1 ? range.label : this.when(picked[0].date)}:`) + '\n' + lines.join('\n') + this.say('\nThese are camera estimates, so treat them as hints.', '\nTantiya lang ito ng camera, kaya gabay lang.');
  }

  private async plateau(query: PersonalQuery) {
    const { workouts } = await this.training(), named = Boolean(query.name || query.englishName), counts = new Map<string, number>();
    for (const workout of workouts.filter(item => item.date >= shiftCalendarDate(this.today, -111))) for (const name of new Set(workout.sets.map(set => set.exercise))) counts.set(name, (counts.get(name) ?? 0) + 1);
    const names = (named ? this.pick(workouts, query) : [...counts.keys()]).sort((a, b) => (counts.get(b) ?? 0) - (counts.get(a) ?? 0)).slice(0, 3);
    if (!names.length) return named ? this.noExercise(query) : this.say('You have no saved sets from the past few months, so I cannot see a trend yet.', 'Wala kang naka-save na set nitong mga nakaraang buwan, kaya wala pa akong makitang trend.');
    const trends = names.map(name => liftTrend(workouts, name, this.today));
    const lines = trends.map(({ exercise, state, now, before, total }) => {
      const compare = now && before ? this.say(` Best in the last four weeks: ${this.set(now.top)}. Best in the twelve weeks before: ${this.set(before.top)}.`, ` Best nitong huling apat na linggo: ${this.set(now.top)}. Best sa labindalawang linggo bago iyon: ${this.set(before.top)}.`) : '';
      const verdict = { up: this.say('still improving, so this is not a plateau.', 'umaangat pa, kaya hindi ito plateau.'), flat: this.say('about the same, which looks like a plateau.', 'halos walang pagbabago, kaya mukhang plateau ito.'), down: this.say('lower than before.', 'mas mababa kaysa dati.'), unknown: this.say(`not enough recent sessions to tell (${v(total)} saved).`, `kulang pa ang recent sessions para masabi (${v(total)} ang naka-save).`) }[state];
      return `• ${v(exercise)}: ${verdict}${compare}`;
    });
    const stuck = trends.filter(trend => trend.state === 'flat' || trend.state === 'down'), advice: string[] = [];
    if (stuck.some(trend => trend.poorForm)) advice.push(this.say('Clean up the reps the camera flagged before adding weight.', 'Ayusin muna ang mga rep na napuna ng camera bago magdagdag ng weight.'));
    if (stuck.length) {
      advice.push(this.say('Take one easier week with about 10% less weight, then build back up.', 'Mag-deload ng isang linggo, bawasan ng mga 10% ang weight, saka umakyat ulit.'));
      advice.push(this.say('Add reps first. Add the smallest plate only when every set reaches the top of your rep range.', 'Reps muna ang dagdagan. Magdagdag ng pinakamaliit na plate kapag naabot na ng lahat ng set ang taas ng rep range mo.'));
      // Fewer than about six sessions in four weeks is less than twice a week.
      if (stuck.some(trend => trend.sessions < 6)) advice.push(this.say('Try training this lift two times a week.', 'Subukang i-train ang lift na ito nang dalawang beses sa isang linggo.'));
      advice.push(this.say('Check your sleep, protein and total food, since low recovery also stalls lifts.', 'Tingnan ang tulog, protein at kabuuang kain mo, dahil nakakapigil din ng progress ang kulang na recovery.'));
    } else if (trends.some(trend => trend.state === 'up')) advice.push(this.say('Keep your current plan and add weight only when every set reaches your target reps with good form.', 'Ituloy ang plan mo at magdagdag lang ng weight kapag naabot ng lahat ng set ang target reps nang maayos ang form.'));
    else advice.push(this.say('Log this lift for a few more weeks so the trend can show.', 'I-log pa ang lift na ito nang ilang linggo para makita ang trend.'));
    advice.push(this.say('If a lift hurts, stop and get it checked.', 'Kung masakit ang galaw, tumigil at magpatingin.'));
    return this.say('From your saved sets:', 'Mula sa mga naka-save mong set:') + '\n' + lines.join('\n') + this.say('\n\nWhat to do:\n', '\n\nAno ang puwedeng gawin:\n') + advice.map(line => '• ' + line).join('\n');
  }

  private async progress(query: PersonalQuery) {
    const metric = (['weight', 'waist', 'chest', 'arms', 'benchPress'] as const).find(item => item === query.metric) ?? 'weight', range = this.range(query, 'all_time');
    const label = { weight: this.say('body weight', 'timbang'), waist: this.say('waist', 'baywang'), chest: this.say('chest', 'dibdib'), arms: this.say('arms', 'braso'), benchPress: 'bench press' }[metric];
    const all = await this.checkIns(metric), found = all.filter(this.within(range)), body = await this.body();
    if (!found.length) {
      const saved = metric === 'weight' ? body.weight && `${body.weight} ${body.weightUnit}` : metric !== 'benchPress' && body[metric].value ? `${body[metric].value} ${body[metric].unit ?? ''}`.trim() : null;
      return this.say(`You have no saved ${label} check-in ${range.label}.`, `Wala kang naka-save na check-in ng ${label} ${range.label}.`) + (saved ? this.say(` Your profile says ${v(saved)}.`, ` Ang nasa profile mo ay ${v(saved)}.`) : '');
    }
    const [latest] = found, first = found.at(-1)!, scale: Record<string, number> = { kg: 1, lb: 0.45359237, cm: 1, in: 2.54 }, change = latest.value - first.value * scale[first.unit] / scale[latest.unit];
    const moved = Math.abs(change) < 0.05 ? this.say('no change', 'walang pagbabago') : change > 0 ? this.say(`up ${v(`${round(change)} ${latest.unit}`)}`, `tumaas ng ${v(`${round(change)} ${latest.unit}`)}`) : this.say(`down ${v(`${round(-change)} ${latest.unit}`)}`, `bumaba ng ${v(`${round(-change)} ${latest.unit}`)}`);
    return this.say(`Your latest saved ${label} is ${v(`${latest.value} ${latest.unit}`)}, on ${this.when(latest.date)}.`, `Ang pinakabago mong naka-save na ${label} ay ${v(`${latest.value} ${latest.unit}`)}, noong ${this.when(latest.date)}.`)
      + (found.length > 1 ? this.say(` Compared with ${v(`${first.value} ${first.unit}`)} on ${this.date(first.date)}: ${moved}, over ${v(found.length)} check-ins.`, ` Kumpara sa ${v(`${first.value} ${first.unit}`)} noong ${this.date(first.date)}: ${moved}, sa ${v(found.length)} check-in.`) : this.say(' One check-in cannot show a trend yet.', ' Hindi pa makikita ang trend sa iisang check-in.'))
      + (metric === 'weight' && body.targetWeight ? this.say(` Your target is ${v(`${body.targetWeight} ${body.weightUnit}`)}.`, ` Ang target mo ay ${v(`${body.targetWeight} ${body.weightUnit}`)}.`) : '');
  }

  private async isMinor() { const { age } = await this.body(); return age !== null && Number(age) < 18; }

  private async bodyMetrics(query: PersonalQuery) {
    const [body, checks] = await Promise.all([this.body(), this.checkIns('weight')]);
    const weight = checks[0] ? checks[0].value * (checks[0].unit === 'lb' ? 0.45359237 : 1) : Number(body.weight) * (body.weightUnit === 'lbs' ? 0.45359237 : 1);
    const height = body.heightUnit === 'ft & in.' ? (Number(body.height) * 12 + Number(body.heightInches ?? 0)) * 2.54 : Number(body.height), age = Number(body.age);
    if (!(weight > 20) || !(height > 90)) return this.say('I cannot work out yours yet: your height or weight is not saved. Add them in Profile, under Personal data.', 'Hindi ko pa makuwenta ang sa iyo: wala pang naka-save na height o weight. Ilagay sa Profile, sa Personal data.');
    const lines: string[] = [], energy = query.metric === 'bmr' || query.metric === 'tdee';
    const from = this.say(`from ${v(round(weight) + ' kg')} and ${v(round(height) + ' cm')}`, `mula sa ${v(round(weight) + ' kg')} at ${v(round(height) + ' cm')}`);
    if (!energy) {
      const bmi = Number((weight / (height / 100) ** 2).toFixed(1)), band = bmi < 18.5 ? this.say('below', 'mas mababa sa') : bmi < 25 ? this.say('inside', 'pasok sa') : this.say('above', 'mas mataas sa');
      // The band is health information, so text that goes to the translator only names the range.
      lines.push(this.say(`Your BMI is ${v(bmi)}, ${from}: weight in kilograms divided by height in metres squared. ${this.language === 'other' ? 'The' : `That is ${band} the`} usual adult range${this.language === 'other' ? ' is' : ' of'} ${v('18.5 to 24.9')}.`, `Ang BMI mo ay ${v(bmi)}, ${from}: timbang sa kilo, hinati sa height sa metro na squared. ${band[0].toUpperCase() + band.slice(1)} karaniwang adult range na ${v('18.5 hanggang 24.9')}.`),
        this.say('BMI does not separate muscle from fat, so a muscular person can score high. It is a rough guide, not a diagnosis.', 'Hindi pinaghihiwalay ng BMI ang muscle at fat, kaya puwedeng mataas ito sa maskulado. Gabay lang ito, hindi diagnosis.'));
    }
    if (energy || query.metric !== 'bmi') {
      const daily = formulaRecommendation({ age, weight, weightUnit: 'kg', height, heightUnit: 'cm', gender: body.gender, activity: body.activity, goal: 'Maintenance' });
      const resting = 10 * weight + 6.25 * height - 5 * age + (body.gender === 'Male' ? 5 : body.gender === 'Female' ? -161 : -78);
      if (daily) lines.push(this.say(`Estimated energy use, ${from} and your saved age, sex and activity: about ${v(round(resting, 0) + ' kcal')} a day at rest (BMR), and about ${v(round(daily.calories, 0) + ' kcal')} a day with your activity (TDEE). Real needs differ from person to person.`, `Tantiyang gamit na energy, ${from} at sa naka-save mong edad, sex at activity: mga ${v(round(resting, 0) + ' kcal')} bawat araw kapag nagpapahinga (BMR), at mga ${v(round(daily.calories, 0) + ' kcal')} bawat araw kasama ang activity mo (TDEE). Iba-iba ang totoong kailangan ng bawat tao.`));
      else if (energy) lines.push(this.say('I need your saved age to estimate this. Add it in Profile, under Personal data.', 'Kailangan ko ang naka-save mong edad para matantiya ito. Ilagay sa Profile, sa Personal data.'));
    }
    return lines.join('\n');
  }

  private async program(query: PersonalQuery) {
    const plan = await this.summary('What is my saved workout program?', 'user-program'), days = rows(plan.days);
    if (!days.length) return this.say('You have no saved Coach program. Open Coach to load one.', 'Wala kang naka-save na Coach program. Buksan ang Coach para magkaroon.');
    const today = (new Date(this.today + 'T00:00:00Z').getUTCDay() + 6) % 7, index = query.period === 'today' ? today : WEEKDAYS.indexOf(query.period ?? '');
    const picked = index >= 0 ? days.filter(day => String(day.name).toLowerCase() === WEEKDAYS[index]) : days;
    const lines = picked.map(day => {
      const weekday = this.say(String(day.name), FIL_WEEKDAYS[WEEKDAYS.indexOf(String(day.name).toLowerCase())] ?? String(day.name)), exercises = rows(day.exercises).filter(item => item.name);
      return day.isWorkoutDay === false ? `• ${weekday}: ${this.say('rest or recovery', 'pahinga o recovery')}` : `• ${weekday}${day.title ? `, ${v(day.title)}` : ''}: ${exercises.length ? exercises.map(item => v(item.prescription ? `${item.name} (${item.prescription})` : item.name)).join(', ') : this.say('no exercises listed', 'walang nakalistang exercise')}`;
    });
    return lines.length ? this.say('Your saved program:', 'Naka-save mong program:') + '\n' + lines.join('\n') : this.say('That day is not in your saved program.', 'Wala ang araw na iyon sa naka-save mong program.');
  }

  private async quests(query: PersonalQuery) {
    const data = await this.summary('What is my Quest level and what are my daily missions?', 'user-activity'), state = object(data.state), all = !['level', 'xp', 'streak', 'missions', 'badges'].includes(query.metric ?? ''), lines: string[] = [];
    if ((all || query.metric === 'level' || query.metric === 'xp') && typeof state.level === 'number') lines.push(this.say(`Level ${v(state.level)}, with ${v(state.totalExperience)} XP in total. ${v(state.experienceToNextLevel)} XP to the next level.`, `Level ${v(state.level)}, may kabuuang ${v(state.totalExperience)} XP. ${v(state.experienceToNextLevel)} XP pa bago ang susunod na level.`));
    if ((all || query.metric === 'streak') && typeof state.dayStreak === 'number') lines.push(this.say(`Current streak: ${this.count(state.dayStreak, 'day', 'araw')}.`, `Kasalukuyang streak: ${v(state.dayStreak)} araw.`));
    if (all || query.metric === 'missions') for (const mission of rows(data.dailyMissions)) lines.push(`• ${v(mission.title)}: ${v(`${mission.progress}/${mission.target}`)}${mission.complete ? this.say(', done', ', tapos na') : ''}`);
    if (query.metric === 'badges') { const earned = rows(data.badges).filter(badge => badge.earned && badge.title).map(badge => v(badge.title)); lines.push(earned.length ? this.say('Badges earned: ', 'Mga nakuhang badge: ') + earned.join(', ') + '.' : this.say('No badges earned yet.', 'Wala pang nakuhang badge.')); }
    return lines.length ? lines.join('\n') : this.say('Your Quests summary is unavailable right now.', 'Hindi available ang Quests summary mo ngayon.');
  }
}
