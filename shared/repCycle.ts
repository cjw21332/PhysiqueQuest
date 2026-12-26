/**
 * Causal repetition-cycle detector for one joint angle.
 *
 * A cycle is a swing away from the resting end and most of the way back. The
 * detector follows the person's own turning points, so it needs no preset start
 * or finish angle: a sit-up with bent knees and one with straight knees both
 * count. It reports what happened; whether the range was good enough is the
 * engine's decision.
 */
export type RepCycle = { startedAt: number; peakAt: number; endedAt: number; restAngle: number; peakAngle: number; rom: number };

export const CYCLE_TUNING = {
  /** Fraction of the outward swing that must be undone before the cycle ends. */
  returnFraction: 0.6,
  /** A swing must reach this share of the person's recent range, so fidgets between reps are ignored. */
  recentRangeShare: 0.45,
  recentCycles: 5,
  /** Cycles seen before the person's range is trusted, so one big setup movement cannot hide the reps after it. */
  learnCycles: 3,
  /** A swing back out this many times the smallest swing, without a return to rest, means the resting position changed. */
  rebase: 3,
};

/** Faster than a joint moves in training; beyond this the landmark jumped, not the limb. */
export const GLITCH = { degreesPerSecond: 600, fastDegreesPerSecond: 1200, minimumDegrees: 35 };

/**
 * Drops single-frame landmark jumps. A sudden change is held back for one sample
 * and accepted only if the next sample agrees with it; normal motion is not delayed.
 */
export function createGlitchFilter(degreesPerSecond = GLITCH.degreesPerSecond) {
  let last: number | null = null, lastAt = 0, pending: number | null = null;
  return {
    reset() { last = null; pending = null; },
    /** The angle to use, or null while it is not believable. */
    update(angle: number, timestamp: number): number | null {
      const limit = Math.max(GLITCH.minimumDegrees, (timestamp - lastAt) * degreesPerSecond / 1000);
      const believable = last === null || Math.abs(angle - last) <= limit
        || (pending !== null && Math.abs(angle - pending) < Math.abs(angle - last));
      if (!believable) { pending = angle; return null; }
      last = angle; lastAt = timestamp; pending = null;
      return angle;
    },
  };
}

export function createCycleDetector(direction: 1 | -1, minSwing: number, tuning = CYCLE_TUNING) {
  let moving = false;
  let low = Infinity, lowAt = 0, high = -Infinity, highAt = 0, trough = Infinity, troughAt = 0;
  const recent: number[] = [];
  const typicalRom = () => [...recent].sort((a, b) => a - b)[Math.floor(recent.length / 2)] ?? 0;
  const threshold = () => Math.max(minSwing, recent.length < tuning.learnCycles ? 0 : typicalRom() * tuning.recentRangeShare);
  return {
    /** Swing of the cycle in progress, degrees; 0 while resting. */
    swing: () => (moving ? high - low : 0),
    /** Median range of the last few cycles, degrees. */
    typicalRom,
    /** Time since the cycle in progress left rest; 0 while resting. */
    elapsed: (now: number) => (moving ? now - lowAt : 0),
    returning: (angle: number) => moving && high - angle * direction > 5,
    /** Discard the cycle in progress but keep what was learned about this person's range. */
    restart() { moving = false; low = Infinity; high = -Infinity; },
    update(angle: number, timestamp: number): RepCycle | null {
      const value = angle * direction;
      if (!moving) {
        if (value < low) low = value;
        // The rep starts when the joint leaves rest, not when it first got there.
        if (value <= low + 3) lowAt = timestamp;
        if (value - low < threshold()) return null;
        moving = true; high = trough = value; highAt = troughAt = timestamp;
        return null;
      }
      if (value > high) { high = trough = value; highAt = troughAt = timestamp; return null; }
      if (value < trough) { trough = value; troughAt = timestamp; }
      const rom = high - low;
      if (high - value < rom * tuning.returnFraction) {
        // Standing up, sitting down or turning never comes back. Count from the new position instead of waiting for the old one.
        if (value - trough >= minSwing * tuning.rebase) { low = trough; lowAt = troughAt; high = trough = value; highAt = troughAt = timestamp; }
        return null;
      }
      const cycle = { startedAt: lowAt, peakAt: highAt, endedAt: timestamp, restAngle: low * direction, peakAngle: high * direction, rom };
      recent.push(rom);
      if (recent.length > tuning.recentCycles) recent.shift();
      moving = false; low = value; lowAt = timestamp; high = -Infinity;
      return cycle;
    },
  };
}

export const middle = (values: number[]) => [...values].sort((a, b) => a - b)[values.length >> 1] ?? 0;
/** Upper-middle range: a few short reps do not lower it and one big setup movement does not raise it. */
export const usualRange = (roms: number[]) => [...roms].sort((a, b) => a - b)[Math.round((roms.length - 1) * 0.75)] ?? 0;

/**
 * Share of the usual range a repetition needs to be full. Someone moving very evenly is held close to their own
 * range; when the camera's readings wobble from rep to rep, only a clearly short one is called partial.
 */
export function fullShare(roms: number[]) {
  const usual = middle(roms);
  return roms.length < 4 || !usual ? 0.7 : Math.max(0.55, Math.min(0.75, 0.8 - 2 * middle(roms.map(rom => Math.abs(rom - usual))) / usual));
}
