// The nutrition card and the daily check-in, kept by the phone itself: they work offline and while the server sleeps.
import * as Notifications from 'expo-notifications';
import { Linking, Platform } from 'react-native';
import { CHECK_IN, CHECK_IN_ID, NEW_DAY, NUTRITION_ID, TEST_ALERT, checkInTime, nutritionCard } from './notices.mjs';

export const NOTICE_MESSAGES = ['notice-status', 'notice-settings', 'notice-test', 'daily-check-in', 'lock-nutrition'];

// The nutrition card changes with every meal, so it must never pop up or make a sound.
Notifications.setNotificationHandler({ handleNotification: async ({ request }) => {
  const alert = request.identifier !== NUTRITION_ID;
  return { shouldShowBanner: alert, shouldShowList: true, shouldPlaySound: alert, shouldSetBadge: false };
} });

const ALERTS = 'default', NUTRITION = 'nutrition';
async function prepareChannels() {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync(ALERTS, { name: 'Alerts', importance: Notifications.AndroidImportance.DEFAULT });
  // Default importance with no sound: some phones keep "silent" channels off the lock screen.
  await Notifications.setNotificationChannelAsync(NUTRITION, { name: 'Nutrition on lock screen', importance: Notifications.AndroidImportance.DEFAULT, lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC, sound: null, enableVibrate: false, showBadge: false });
}

/** Handles the page's requests one at a time. Only `ask` opens the phone's permission prompt. Resolves to what the page should hear back, if anything. */
async function handle(message: { type?: string; ask?: boolean; on?: boolean }): Promise<object | void> {
  if (message.type === 'notice-settings') { await Linking.openSettings(); return; }
  let permission = await Notifications.getPermissionsAsync();
  if (message.type === 'notice-status') {
    if (message.ask === true && !permission.granted && permission.canAskAgain) { await prepareChannels(); permission = await Notifications.requestPermissionsAsync(); }
    return { granted: permission.granted, canAsk: permission.canAskAgain };
  }
  if (message.type === 'notice-test' && permission.granted) {
    await prepareChannels();
    await Notifications.scheduleNotificationAsync({ content: { ...TEST_ALERT, sound: true }, trigger: { channelId: ALERTS } });
  }
  if (message.type === 'daily-check-in') {
    const time = checkInTime(message);
    if (!time || !permission.granted) { await Notifications.cancelScheduledNotificationAsync(CHECK_IN_ID); return; }
    await prepareChannels();
    await Notifications.scheduleNotificationAsync({ identifier: CHECK_IN_ID, content: { ...CHECK_IN, sound: true }, trigger: { type: Notifications.SchedulableTriggerInputTypes.DAILY, ...time, channelId: ALERTS } });
  }
  if (message.type === 'lock-nutrition') {
    if (message.on !== true) { await clearNutrition(); return; }
    const card = nutritionCard(message);
    if (!card || !permission.granted) return;
    await prepareChannels();
    const look = { sticky: true, autoDismiss: false, sound: false, color: '#0b5d42' };
    await Notifications.scheduleNotificationAsync({ identifier: NUTRITION_ID, content: { ...card, ...look }, trigger: { channelId: NUTRITION } });
    // The same numbers go along: our Android app shows them again after a restart, and only their targets once the day has changed.
    await Notifications.scheduleNotificationAsync({ identifier: NUTRITION_ID, content: { ...NEW_DAY, ...look, data: card.data }, trigger: { type: Notifications.SchedulableTriggerInputTypes.DAILY, hour: 0, minute: 0, channelId: NUTRITION } });
  }
}
async function clearNutrition() {
  await Notifications.cancelScheduledNotificationAsync(NUTRITION_ID);
  await Notifications.dismissNotificationAsync(NUTRITION_ID);
}

// One at a time, so a quick "off" can never be overtaken by the "on" before it.
let last: Promise<unknown> = Promise.resolve();
const queue = <T,>(work: () => Promise<T>) => { const next = last.then(work); last = next.catch(() => undefined); return next; };

export const handleNotice = (message: Parameters<typeof handle>[0]) => queue(() => handle(message));
/** Signed out: nothing personal stays on the lock screen, and nobody else gets this person's reminder. */
export const clearNotices = () => queue(async () => { await clearNutrition(); await Notifications.cancelScheduledNotificationAsync(CHECK_IN_ID); });
