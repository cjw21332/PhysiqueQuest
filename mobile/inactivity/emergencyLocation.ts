import * as Location from 'expo-location';

export type Place = { lat: number; lng: number; accuracyMeters?: number };
const RECENT_MS = 2 * 60_000;

/** Asks for location, and to switch it on if the phone has it off. Both open a system question, so use it only before tracking starts. */
export async function askLocation(): Promise<void> {
  try {
    if (!(await Location.requestForegroundPermissionsAsync()).granted) return;
    if (!await Location.hasServicesEnabledAsync()) await Location.enableNetworkProviderAsync();
  } catch { /* Refused: the text goes out without a location. */ }
}

const FRESH_MS = 60_000, SEARCH_MS = 90_000, SIMILAR_M = 5;
type Fix = Place & { at: number };

/**
 * Watches the position until `stop()` or 90 s, because the first fix after location wakes up is often coarse.
 * `best()` is the most accurate fix from the last minute (the newer one when accuracy is similar), else the last known position.
 * Never asks for permission and never throws.
 */
export function startPlaceSearch(): { best(): Place | null; stop(): void } {
  const fixes: Fix[] = [];
  let fallback: Fix | null = null, subscription: Location.LocationSubscription | undefined, stopped = false;
  const toFix = (fix: Location.LocationObject | null): Fix | null => fix && { lat: fix.coords.latitude, lng: fix.coords.longitude, accuracyMeters: fix.coords.accuracy ?? undefined, at: fix.timestamp };
  const stop = () => { stopped = true; clearTimeout(timer); try { subscription?.remove(); } catch { /* already gone */ } subscription = undefined; };
  const timer = setTimeout(stop, SEARCH_MS);
  void (async () => {
    try {
      if (!(await Location.getForegroundPermissionsAsync()).granted || stopped) return;
      fallback = toFix(await Location.getLastKnownPositionAsync({ maxAge: RECENT_MS }).catch(() => null));
      const sub = await Location.watchPositionAsync(
        { accuracy: Location.Accuracy.BestForNavigation, timeInterval: 1000, distanceInterval: 0 },
        fix => { const next = toFix(fix); if (next && !stopped) { fixes.push(next); if (fixes.length > 20) fixes.shift(); } },
      );
      if (stopped) sub.remove(); else subscription = sub;
    } catch { /* No location: the text goes out without it. */ }
  })();
  return {
    stop,
    best() {
      const now = Date.now();
      let best: Fix | null = null;
      for (const fix of fixes.slice().reverse()) { // newest first, so an older fix must be clearly better to win
        if (now - fix.at > FRESH_MS) break;
        if (!best || (fix.accuracyMeters ?? Infinity) < (best.accuracyMeters ?? Infinity) - SIMILAR_M) best = fix;
      }
      if (!best && fallback && now - fallback.at <= RECENT_MS) best = fallback;
      return best && { lat: best.lat, lng: best.lng, accuracyMeters: best.accuracyMeters };
    },
  };
}
