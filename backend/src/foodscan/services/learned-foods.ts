import { createHash, createHmac } from 'node:crypto';
import { foodKey, foodWords, isSpecificName, libraryFood, libraryFoodByKey, type LibraryFood } from './food-library.js';
import { FOODS } from './food-library.generated.js';
import type { NutrientResult } from './usda.service.js';
import type { Entry, WebFood } from './web-nutrition.js';

type Doc = Record<string, unknown>;
type Rows = {
  findOne(filter: Doc): Promise<Doc | null>;
  find(filter: Doc, options?: { sort?: Record<string, 1 | -1>; limit?: number }): Promise<Doc[]>;
  insertOne(doc: Doc): Promise<unknown>;
  updateOne(filter: Doc, update: Doc): Promise<{ matchedCount: number }>;
  findOneAndUpdate(filter: Doc, update: Doc, options: { upsert?: boolean; returnDocument: 'after' }): Promise<Doc | null>;
};
/** The few database calls learned foods need; Render and the Cloudflare Worker each pass their own. */
export type FoodDb = { collection(name: string): Rows };
export const FOOD_DB = 'FOOD_DB';

type Status = 'estimate' | 'checked' | 'approved' | 'removed' | 'merged';
export type LearnedFood = {
  _id: number; key: string; name: string; words: string[]; status: Status; into?: number;
  kcal: number; protein: number; carbs: number; fat: number; fiber: number | null;
  urls: string[]; rejectedUrls: string[]; /** Notes for the reviewer. */ disputed?: boolean; similarTo?: number;
  version: number; history: Doc[]; createdAt: Date; updatedAt: Date;
};
type Values = Pick<LearnedFood, 'kcal' | 'protein' | 'carbs' | 'fat' | 'fiber'>;
const VALUES = ['kcal', 'protein', 'carbs', 'fat', 'fiber'] as const;
const LABEL: Record<Status, string> = { estimate: 'Web estimate', checked: 'Web, two sites agree', approved: 'Reviewed', removed: '', merged: '' };
const LIVE: Status[] = ['estimate', 'checked', 'approved'];

/** Far above every USDA number and our own recipes, inside the 12 digits a food number may have. */
const FIRST_ID = 100_000_000_000;
export const isLearnedId = (id: number) => id >= FIRST_ID;
/** The number comes from the name's words, so the database's own unique _id makes a second record of one food impossible. */
const idOf = (key: string) => FIRST_ID + Number(BigInt(`0x${createHash('sha256').update(`food:${key}`).digest('hex').slice(0, 15)}`) % 899_999_999_999n);
const duplicate = (error: unknown) => (error as { code?: unknown })?.code === 11000 || String((error as Error)?.message).includes('E11000');
const plainWords = (names: string[]) => [...new Set(names.flatMap(name => [...name.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().split(/[^a-z0-9]+/).filter(word => word.length > 1), ...foodWords(name)]))].slice(0, 60);
/** People are counted, never stored: the mark cannot be turned back into an account. */
const mark = (userId: string) => createHmac('sha256', process.env.JWT_SECRET ?? '').update(`food-vote:${userId}`).digest('base64url').slice(0, 22);

export const VOTES_NEEDED = 3;
export const WEB_FOODS_PER_DAY = 10;
export const PHONE_FOODS = 1000;

export function toNutrients(food: LearnedFood): NutrientResult & { source: string } {
  return { fdcId: food._id, description: food.name, dataType: LABEL[food.status], source: `${food.status === 'estimate' ? 'Web nutrition estimate' : food.status === 'checked' ? 'Web nutrition, two sites agree' : 'Reviewed web nutrition'}: ${food.urls[0] ?? ''}`,
    kcal_per_100g: food.kcal, protein_g_per_100g: food.protein, carbs_g_per_100g: food.carbs, fat_g_per_100g: food.fat, fiber_g_per_100g: food.fiber };
}

export function learnedFoods(db: FoodDb) {
  const foods = db.collection('learned_foods'), names = db.collection('food_names'), votes = db.collection('food_name_votes'), reports = db.collection('food_reports'), limits = db.collection('auth_rate_limits');
  const byId = async (id: number) => await foods.findOne({ _id: id }) as LearnedFood | null;

  /** The food behind a number. A merged food answers with the one it was merged into. */
  async function record(id: number): Promise<(NutrientResult & { source?: string }) | undefined> {
    let food = await byId(id);
    if (food?.status === 'merged') { const own = libraryFood(food.into!); if (own) return own; food = await byId(food.into!); }
    return food && LIVE.includes(food.status) ? toNutrients(food) : undefined;
  }

  /** The first of these names that we know, in this order. */
  async function find(list: string[]): Promise<LibraryFood | (NutrientResult & { source?: string }) | undefined> {
    const keys = [...new Set(list.map(foodKey).filter(Boolean))];
    if (!keys.length) return undefined;
    const [aliases, own] = await Promise.all([names.find({ _id: { $in: keys } }), foods.find({ _id: { $in: keys.map(idOf) } }) as Promise<unknown> as Promise<LearnedFood[]>]);
    for (const key of keys) {
      const alias = aliases.find(row => row._id === key && row.food != null)?.food as number | undefined;
      const known = libraryFoodByKey(key) ?? (alias === undefined ? undefined : libraryFood(alias) ?? await record(alias));
      if (known) return known;
      const food = own.find(row => row._id === idOf(key));
      if (food && food.status !== 'removed') { const found = food.status === 'merged' ? await record(food._id) : toNutrients(food); if (found) return found; }
    }
    return undefined;
  }

  /** Foods that share at least half of all their words. */
  async function similar(key: string): Promise<{ id: number; key: string; kcal: number }[]> {
    const words = key.split(' ');
    const near = (other: string) => { const theirs = other.split(' '), shared = theirs.filter(word => words.includes(word)).length; return other !== key && shared * 2 >= new Set([...words, ...theirs]).size; };
    const learned = await foods.find({ status: { $in: LIVE }, words: { $in: words } }, { limit: 200 }) as unknown as LearnedFood[];
    return [...FOODS.map(food => ({ id: food.fdcId, key: foodKey(food.description), kcal: food.kcal_per_100g })), ...learned.map(food => ({ id: food._id, key: food.key, kcal: food.kcal }))].filter(food => near(food.key));
  }

  /** Keeps a web food for everyone, or returns the record that already exists. Undefined when the numbers cannot be trusted. */
  async function learn(name: string, web: WebFood): Promise<NutrientResult | undefined> {
    const known = await find([name, ...(isSpecificName(web.entry.name) ? [web.entry.name] : [])]);
    if (known) return known;
    const key = foodKey(name), id = idOf(key), { entry, other } = web, now = new Date();
    if (!key) return undefined;
    const alike = await similar(key), before = await byId(id);
    // One odd neighbour proves nothing; two or more give a believable range.
    if (alike.length >= 2 && (entry.kcal > Math.max(...alike.map(food => food.kcal)) * 2.5 || entry.kcal < Math.min(...alike.map(food => food.kcal)) * 0.4)) return undefined;
    const pages = [entry, ...(other ? [other] : [])], url = (page: Entry) => page.url!;
    if (before?.rejectedUrls?.includes(url(entry))) return undefined;
    const food: Omit<LearnedFood, 'rejectedUrls' | 'version' | 'history'> = { _id: id, key, name: name.trim().slice(0, 120), words: plainWords([name, entry.name]), status: other && web.agree ? 'checked' : 'estimate',
      kcal: entry.kcal, protein: entry.protein, carbs: entry.carbs, fat: entry.fat, fiber: entry.fiber ?? null, urls: pages.map(url), createdAt: now, updatedAt: now,
      ...(other && !web.agree ? { disputed: true } : {}), ...(alike[0] ? { similarTo: alike[0].id } : {}) };
    try { await foods.insertOne({ ...food, rejectedUrls: [], version: 1, history: [] }); }
    catch (error) {
      if (!duplicate(error)) throw error;
      // Someone else saved it first, or it was removed as wrong and this is a different page.
      const { _id, createdAt, ...rest } = food;
      await foods.updateOne({ _id, status: 'removed' }, { $set: rest, $inc: { version: 1 } });
    }
    return record(id);
  }

  /** Every learned food whose words start with what was typed. */
  async function search(query: string, limit = 50) {
    const typed = query.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean).slice(0, 8);
    const wanted = typed.map(word => ({ word, same: foodWords(word)[0] })).filter(item => item.same);
    if (!wanted.length) return [];
    const longest = wanted.reduce((a, b) => (b.word.length > a.word.length ? b : a));
    // shortcut: reads the whole collection, add an index on `words` past about 10,000 foods.
    const rows = await foods.find({ status: { $in: LIVE }, $or: [{ words: { $regex: `^${longest.word}` } }, { words: longest.same }] }, { limit: 500 }) as unknown as LearnedFood[];
    const typedKey = foodKey(query);
    return rows.filter(food => wanted.every(({ word, same }) => food.words.some(own => own.startsWith(word) || own === same)))
      .sort((a, b) => Number(b.key === typedKey) - Number(a.key === typedKey) || a.name.length - b.name.length || a.name.localeCompare(b.name)).slice(0, limit)
      .map(food => ({ fdc_id: food._id, id: `learned:${food._id}`, source: 'PhysiqueQuest', description: food.name, data_type: LABEL[food.status] }));
  }

  /** What changed since a moment, for the copy kept on phones. */
  async function changes(since: Date | null) {
    const at = new Date();
    const rows = await foods.find(since ? { updatedAt: { $gt: since } } : { status: { $in: LIVE } }, { sort: { updatedAt: -1 }, limit: PHONE_FOODS }) as unknown as LearnedFood[];
    const live = rows.filter(food => LIVE.includes(food.status));
    return { at: at.toISOString(), gone: rows.filter(food => !LIVE.includes(food.status)).map(food => food._id),
      foods: live.map(food => ({ id: food._id, name: food.name, words: food.words, label: LABEL[food.status], per_100g: { kcal: food.kcal, protein_g: food.protein, carbs_g: food.carbs, fat_g: food.fat, fiber_g: food.fiber } })) };
  }

  /** Counts one paid web search; false when today's are used up. */
  async function allowWeb(userId: string) {
    const day = Math.floor(Date.now() / 86_400_000);
    const row = await limits.findOneAndUpdate({ _id: createHash('sha256').update(`webfood:${userId}:${day}`).digest('hex') }, { $inc: { hits: 1 }, $setOnInsert: { expiresAt: new Date((day + 2) * 86_400_000) } }, { upsert: true, returnDocument: 'after' });
    return Number(row?.hits) <= WEB_FOODS_PER_DAY;
  }

  const exists = async (id: number) => Boolean(libraryFood(id) ?? (isLearnedId(id) ? await record(id) : undefined));

  /** Gives a name to one food. The name's own _id keeps two foods from ever sharing it. */
  async function claimName(name: string, id: number) {
    const key = foodKey(name);
    if (!key || await find([name])) return false;
    const taken = await names.updateOne({ _id: key, food: null }, { $set: { food: id, name } });
    if (!taken.matchedCount) try { await names.insertOne({ _id: key, food: id, name, at: new Date() }); } catch (error) { if (duplicate(error)) return false; throw error; }
    if (isLearnedId(id)) await foods.updateOne({ _id: id }, { $addToSet: { words: { $each: plainWords([name]) } }, $set: { updatedAt: new Date() } });
    return true;
  }

  /** Someone corrected a scan from `name` to this food. Three different people make it another name for the food. */
  async function vote(id: number, name: string, userId: string) {
    if (!isSpecificName(name) || name.length > 80 || !/^[\p{L}\p{M}\d ,.'()&/-]+$/u.test(name) || !await exists(id) || await find([name])) return false;
    const row = await votes.findOneAndUpdate({ _id: `${id}|${foodKey(name)}` }, { $addToSet: { voters: mark(userId) }, $setOnInsert: { food: id, name, at: new Date() } }, { upsert: true, returnDocument: 'after' });
    return (row?.voters as string[]).length >= VOTES_NEEDED && claimName(name, id);
  }

  async function report(id: number, userId: string) {
    if (!await exists(id)) return false;
    await reports.findOneAndUpdate({ _id: id }, { $addToSet: { reporters: mark(userId) }, $set: { open: true, lastAt: new Date() } }, { upsert: true, returnDocument: 'after' });
    return true;
  }

  /** For the admin console: reported foods first, then those not reviewed yet. */
  async function review() {
    const [rows, open] = await Promise.all([foods.find({ status: { $in: LIVE } }, { sort: { updatedAt: -1 }, limit: 500 }) as Promise<unknown> as Promise<LearnedFood[]>, reports.find({ open: true }, { sort: { lastAt: -1 }, limit: 200 })]);
    const count = new Map(open.map(row => [row._id as number, (row.reporters as string[]).length]));
    const nameOf = (id?: number) => (id === undefined ? undefined : libraryFood(id)?.description ?? rows.find(food => food._id === id)?.name);
    const items = rows.map(food => ({ id: food._id, name: food.name, status: food.status, kcal: food.kcal, protein: food.protein, carbs: food.carbs, fat: food.fat, fiber: food.fiber, urls: food.urls, version: food.version, disputed: Boolean(food.disputed), similar: nameOf(food.similarTo), reports: count.get(food._id) ?? 0, editable: true }));
    // Our own recipes live in the code: a report on one shows here, the fix is made in the recipe file.
    const own = open.flatMap(row => { const food = libraryFood(row._id as number); return food ? [{ id: food.fdcId, name: food.description, status: 'library', kcal: food.kcal_per_100g, protein: food.protein_g_per_100g, carbs: food.carbs_g_per_100g, fat: food.fat_g_per_100g, fiber: food.fiber_g_per_100g, urls: [] as string[], version: 1, disputed: false, similar: undefined, reports: count.get(food.fdcId)!, editable: false }] : []; });
    const rank = (item: { reports: number; status: string; disputed: boolean }) => item.reports * 10 + Number(item.disputed) * 5 + Number(item.status === 'estimate');
    return [...own, ...items].sort((a, b) => rank(b) - rank(a));
  }

  const close = (id: number) => reports.updateOne({ _id: id }, { $set: { open: false, reporters: [] } });
  /** One admin decision. Numbers only ever change here, as a new version with the old ones kept. */
  async function decide(id: number, action: 'approve' | 'correct' | 'merge' | 'remove' | 'dismiss', change: { values?: Values; into?: number } = {}): Promise<boolean> {
    const now = new Date();
    if (action === 'dismiss') { await close(id); return true; }
    const food = await byId(id);
    if (!food || !LIVE.includes(food.status)) return false;
    const old = { version: food.version, at: now, status: food.status, ...Object.fromEntries(VALUES.map(key => [key, food[key]])) };
    const filter = { _id: id, version: food.version };
    let set: Doc;
    if (action === 'approve') set = { status: 'approved', disputed: false };
    else if (action === 'correct') set = { status: 'approved', disputed: false, ...change.values };
    else if (action === 'remove') set = { status: 'removed', rejectedUrls: [...new Set([...food.rejectedUrls, ...food.urls])] };
    else { if (change.into === undefined || change.into === id || !await exists(change.into)) return false; set = { status: 'merged', into: libraryFood(change.into) ? change.into : (await record(change.into))!.fdcId }; if (set.into === id) return false; }
    // The version makes two admins deciding at once safe: the second one is told to look again.
    const done = await foods.updateOne(filter, { $set: { ...set, updatedAt: now }, $inc: { version: 1 }, $push: { history: old } });
    if (!done.matchedCount) return false;
    if (action === 'merge' || action === 'remove') {
      const target = action === 'merge' ? set.into as number : null;
      for (const row of await names.find({ food: id })) await names.updateOne({ _id: row._id }, { $set: { food: target } });
      if (target !== null) for (const row of await foods.find({ status: 'merged', into: id })) await foods.updateOne({ _id: row._id }, { $set: { into: target } });
      if (target !== null && isLearnedId(target)) await foods.updateOne({ _id: target }, { $addToSet: { words: { $each: food.words } }, $set: { updatedAt: now } });
    }
    await close(id);
    return true;
  }

  return { find, record, learn, search, changes, allowWeb, vote, report, review, decide };
}
export type LearnedFoods = ReturnType<typeof learnedFoods>;
