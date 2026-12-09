// Captures the real app screens shown on the promo site (promo/), with demo data only (no real accounts).
// Usage: start `npm run dev` in frontend, then `node scripts/capture-landing-shots.mjs`.
import { chromium } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const BASE = process.env.BASE_URL || 'http://localhost:3000';
const OUT = new URL('../../promo/public/landing/', import.meta.url);
const H = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };

const profile = { name: 'Alex', email: 'alex@example.test', goal: 'Build muscle', weight: '72', weightUnit: 'kg', targetWeight: '78', targetDate: '2027-04-30', duration: '45 min', equipment: ['Dumbbells', 'Barbell'], days: ['Monday', 'Tuesday', 'Thursday', 'Saturday'], createdAt: '2026-09-01', photo: '' };
const ex = (name, prescription = '4 × 8', equipment = 'Dumbbells') => ({ id: name.toLowerCase().replace(/ /g, '-'), name, tracking: 'AI tracked', prescription, muscle: 'Chest', equipment });
const plan = { duration: '45 min', sets: '3 × 10', weekLabel: 'This week', libraryReady: true, days: Array.from({ length: 7 }, (_, i) => ({ index: i, name: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'][i], isWorkoutDay: i % 2 === 0, title: ['Upper Body — Push', 'Rest', 'Lower Body', 'Rest', 'Upper Body — Pull', 'Rest', 'Full Body'][i],
  exercises: i % 2 ? [] : [ex('Bench Press', '4 × 8', 'Barbell'), ex('Overhead Press', '3 × 10'), ex('Incline Dumbbell Press', '3 × 12'), ex('Lateral Raise', '3 × 15'), ex('Triceps Dips', '3 × 12')] })) };
const activity = {
  state: { timezone: 'UTC', level: 7, dayStreak: 12, earnedPoints: 1840, currentExp: 640, nextLevelExp: 1000, activityDates: Array.from({ length: 12 }, (_, i) => new Date(Date.UTC(2026, 10, 26 + i)).toISOString().slice(0, 10)), accountCreatedAt: '2026-09-01' },
  dailyMissions: [
    { key: 'workout', title: 'Train today: log 1 working set', progress: 1, target: 1, complete: true },
    { key: 'meals', title: 'Log 3 meals', progress: 2, target: 3, complete: false },
    { key: 'water', title: 'Drink 8 glasses of water', progress: 6, target: 8, complete: false },
  ],
};
const leaderboard = {
  entries: Array.from({ length: 7 }, (_, i) => ({ userId: `p${i}`, rank: i + 1, name: ['Jordan R.', 'Alex', 'Sam K.', 'Riley T.', 'Morgan L.', 'Casey D.', 'Jamie P.'][i], points: 2210 - i * 190, movement: i === 1 ? 2 : null, isCurrentUser: i === 1 })),
  self: { userId: 'p1', rank: 2, points: 2020, movement: 2, isCurrentUser: true },
};

async function mock(page) {
  await page.clock.setFixedTime(new Date('2026-12-07T08:00:00Z'));
  await page.addInitScript(() => { localStorage.setItem('physiquequest-auth', JSON.stringify({ id: 'demo', token: 'demo' })); sessionStorage.setItem('pq-whats-new-shown', '1'); });
  await page.route('**/api/**', route => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: H });
    const path = new URL(req.url()).pathname;
    let json = {};
    if (/auth\/session\/(migrate|refresh)$/.test(path)) json = { access_token: 'demo', expires_in: 3600, user: { id: 'demo', name: 'Alex', email: 'alex@example.test', emailVerified: true } };
    else if (path.endsWith('/profile')) json = profile;
    else if (path.endsWith('/settings')) json = { values: {} };
    else if (path.includes('/activity/state')) json = activity;
    else if (path.includes('/leaderboard')) json = leaderboard;
    else if (path.endsWith('/coach/plan')) json = plan;
    else if (path.includes('/workouts/summary')) json = { trainingDates: ['2026-12-01', '2026-12-03', '2026-12-05'], personalRecords: [{ exerciseId: 'bench', name: 'Bench Press', loadKg: 80, date: '2026-12-05' }] };
    else if (path.includes('/workouts')) json = [];
    else if (path.includes('/nutrition')) json = { meals: [{ id: 'm1', date: '2026-12-07', name: 'Chicken rice bowl', calories: 1640, protein: 112, carbs: 190, fat: 46 }], water: [{ date: '2026-12-07', glasses: 6 }] };
    else if (path.endsWith('/progress')) json = Array.from({ length: 8 }, (_, i) => ({ _id: `w${i}`, metric: 'weight', unit: 'kg', value: +(70 + i * .3).toFixed(1), measuredAt: new Date(Date.UTC(2026, 9, 1 + i * 8)).toISOString() }));
    else if (path.endsWith('/notifications')) json = { items: [] };
    return route.fulfill({ json, headers: H });
  });
}

const shots = (process.argv[2] ? process.argv[2].split(',') : ['home', 'coach', 'scan', 'quests', 'quests/leaderboard', 'me']);
await mkdir(OUT, { recursive: true });
const browser = await chromium.launch();
for (const name of shots) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, colorScheme: 'dark' });
  await mock(page);
  await page.goto(`${BASE}/${name}`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);
  await sharp(await page.screenshot({ animations: 'disabled' })).webp({ quality: 82 }).toFile(fileURLToPath(new URL(`${name.split("/").at(-1)}.webp`, OUT)));
  console.log('saved', name);
  await page.close();
}
await browser.close();
