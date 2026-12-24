/** The app tour: what each step shows and when it may start by itself. The screen is in components/AppTour.tsx. */
export type TourStep = {
  id: string;
  /** Page the step is about. */
  path: string;
  /** Part of the page to light up, best match first. */
  target: readonly string[];
  title: string; text: string;
};

/** Only the main features, one short idea each. */
export const TOUR: readonly TourStep[] = [
  { id: 'welcome', path: '/home', target: ['.tabbar'], title: 'Welcome to PhysiqueQuest', text: 'Here is a quick look at the main features. Use these tabs to move around.' },
  { id: 'train', path: '/coach', target: ['.ch-hero', '.ch-today', '.ch-week'], title: 'Train', text: 'Your workout for the day. Track it with the camera, log it yourself, or review a video.' },
  { id: 'eat', path: '/scan', target: ['.sn-log'], title: 'Log your food', text: 'Take a photo, scan a label or search. Your calories for the day add up here.' },
  { id: 'quests', path: '/quests', target: ['.qx-level'], title: 'Earn rewards', text: 'Workouts, meals and water earn you points, levels and badges.' },
  { id: 'progress', path: '/home', target: ['.td-weight'], title: 'See your progress', text: 'Tap here for your weight, strength and personal records.' },
  { id: 'phiq', path: '/home', target: ['.td-ask'], title: 'Ask Phiq', text: 'Your assistant for questions about training and food.' },
  { id: 'profile', path: '/me', target: ['.pf-cols > section:nth-child(1)'], title: 'Make it yours', text: 'Your plan and targets come from these details. You can open this tour again on this page.' },
];

/** Opens the tour from anywhere; AppTour listens. */
export const OPEN_TOUR = 'physiquequest:open-tour';
export const NEW_ACCOUNT_DAYS = 14;
export const tourKey = (userId: string) => `pq-tour-off:${userId}`;

/** New members only: everyone else opens it from Profile. */
export function startsByItself({ createdAt, off, now = Date.now() }: { createdAt?: string; off: boolean; now?: number }) {
  const age = now - Date.parse(createdAt ?? '');
  return !off && Number.isFinite(age) && age < NEW_ACCOUNT_DAYS * 86_400_000;
}
