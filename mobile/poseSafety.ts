import { createMotionMeter } from '../shared/bodyMotion';
type Point = { x: number; y: number; visibility?: number };
export type SafetyPhase = 'unavailable' | 'monitoring' | 'countdown' | 'alarm';
/** A real movement, in body lengths. Checked on still people, on whole sets and on rows (ml/reports/REP_COUNTER_V3.md). */
const MOTION = 0.13, LASTING_MS = 150, ASK_EVERY_S = 10, REPS_VOUCH = 3;

/** Camera-motion-resistant relative body motion; no images or landmarks are retained outside this session.
 * Stillness and countdown windows follow the exercise intensity (see SAFETY_PROFILE). */
export function createPoseSafety({ stillMs: STILL_MS = 30_000, countdownMs: COUNTDOWN_MS = 30_000 } = {}) {
  let phase: SafetyPhase = 'unavailable', lastMove = 0, lastSeen = 0, countdownAt = 0, askedAt = Infinity;
  const meter = createMotionMeter(MOTION, LASTING_MS);
  const reset = () => { phase = 'unavailable'; meter.reset(); };
  function observe(points: readonly Point[], now: number) {
    if (phase !== 'alarm' && meter.moved(points, now)) { lastMove = lastSeen = now; phase = 'monitoring'; }
  }
  /** In a row only the arms move and the hands are hidden, so a counted rep stands in for movement. Not for long: a jittery picture can fake one. */
  function rep(now: number) { if (phase === 'monitoring' && now - lastSeen < STILL_MS * REPS_VOUCH) lastMove = now; }
  function tick(now: number) {
    if (phase === 'monitoring' && now - lastMove >= STILL_MS) { phase = 'countdown'; countdownAt = now; askedAt = Infinity; }
    if (phase === 'countdown' && now - countdownAt >= COUNTDOWN_MS) phase = 'alarm';
    const seconds = phase === 'countdown' ? Math.max(0, Math.ceil((COUNTDOWN_MS - (now - countdownAt)) / 1000)) : 0;
    // Someone lying still is not looking at the screen, so the question is also spoken: at once, then every ten seconds.
    const ask = phase === 'countdown' && askedAt - seconds >= ASK_EVERY_S;
    if (ask) askedAt = seconds;
    return { phase, seconds, ask };
  }
  return { start(now: number) { if (phase === 'unavailable') { phase = 'monitoring'; lastMove = lastSeen = now; } }, observe, rep, tick, reset, movement(now: number) { if (phase === 'monitoring' || phase === 'countdown') { phase = 'monitoring'; lastMove = lastSeen = now; } }, okay(now: number) { if (phase === 'countdown') { phase = 'monitoring'; lastMove = lastSeen = now; } } };
}
