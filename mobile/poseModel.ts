import * as SecureStore from 'expo-secure-store';

export type PoseModel = 'lite' | 'full';
const KEY = 'pq.pose.model.v1';
/** Average time per picture. The full model takes roughly twice as long as the light one, and 15 pictures a second leave 66 ms each. */
export const MODEL_SPEED = { liteFastEnoughMs: 28, fullTooSlowMs: 55 } as const;

/** The model for the next set, from how fast this one ran. A phone that found the full model too slow stays on the light one. */
export function nextPoseModel(used: PoseModel, ms: number): PoseModel | 'lite-only' {
  if (used === 'full') return ms > MODEL_SPEED.fullTooSlowMs ? 'lite-only' : 'full';
  return ms <= MODEL_SPEED.liteFastEnoughMs ? 'full' : 'lite';
}

let choice: Promise<string | null> | null = null;
const saved = () => (choice ??= SecureStore.getItemAsync(KEY).catch(() => null));
/** Decided before the camera opens and never changed during a set: a restart would lose reps. */
export const poseModel = async (): Promise<PoseModel> => ((await saved()) === 'full' ? 'full' : 'lite');
export async function rememberPoseSpeed(used: PoseModel, ms: number) {
  const before = await saved(), next = nextPoseModel(used, ms);
  if (before === 'lite-only' || before === next) return;
  choice = Promise.resolve(next);
  await SecureStore.setItemAsync(KEY, next).catch(() => {});
}
