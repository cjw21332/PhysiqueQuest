import { bodyFront } from 'react-native-body-highlighter/dist/assets/bodyFront';
import { bodyBack } from 'react-native-body-highlighter/dist/assets/bodyBack';
import { bodyFemaleFront } from 'react-native-body-highlighter/dist/assets/bodyFemaleFront';
import { bodyFemaleBack } from 'react-native-body-highlighter/dist/assets/bodyFemaleBack';
import { regionColor } from '../lib/muscleRegions';
import { resolveProgressMuscles, type ProgressMuscle } from '../lib/progressMuscles';

export type MapPart = { slug: string; intensity: number; side: 'left' | 'right' | null };
const views = {
  male: [['Front', bodyFront, '0 0 724 1448'], ['Back', bodyBack, '724 0 724 1448']],
  female: [['Front', bodyFemaleFront, '-44 -10 728 1448'], ['Back', bodyFemaleBack, '779 -10 728 1448']],
} as const;

/** react-native-body-highlighter's artwork without its React Native renderer, which this web screen cannot run. */
export default function BodyMap({ parts, female, label }: { parts: MapPart[]; female: boolean; label: string }) {
  return <div className="ch-map" role="img" aria-label={label}>{views[female ? 'female' : 'male'].map(([title, regions, viewBox]) => <figure key={title}><svg viewBox={viewBox} aria-hidden="true">{regions.flatMap(region => (['common', 'left', 'right'] as const).flatMap(half => {
    // The artwork names halves as the viewer sees them, so the front view mirrors the person's own left and right.
    const side = half === 'common' ? null : title === 'Front' ? half === 'left' ? 'right' : 'left' : half;
    const part = parts.find(item => item.slug === region.slug && (item.side === null || side === null || item.side === side));
    return (region.path?.[half] ?? []).map((d, index) => <path key={`${region.slug}-${half}-${index}`} d={d} fill={part ? regionColor(region.slug!, part.intensity) : region.slug === 'hair' ? 'var(--gray-mid)' : 'var(--line)'}/>);
  }))}</svg><figcaption>{title}</figcaption></figure>)}</div>;
}

const SLUGS: Record<ProgressMuscle, string[]> = {
  Chest: ['chest'], Back: ['upper-back', 'lower-back'], Shoulders: ['deltoids'], Biceps: ['biceps'], Triceps: ['triceps'],
  Quadriceps: ['quadriceps'], Hamstrings: ['hamstring'], Glutes: ['gluteal'], Calves: ['calves'], Core: ['abs', 'obliques'],
};
const LOWER = ['quadriceps', 'hamstring', 'gluteal', 'calves'];

/** Regions of the artwork a workout trains, from each exercise's own target muscle, or its name when that is missing. */
export const trainedRegions = (exercises: { name: string; targetMuscle?: string }[]) =>
  [...new Set(exercises.flatMap(exercise => resolveProgressMuscles(exercise.name, [exercise.targetMuscle ?? '']).muscles).flatMap(muscle => SLUGS[muscle]))];

/** Half of one figure for an emerald surface: the side and half that show most of the trained muscles, those in lime. */
export function BodyFigure({ regions, female }: { regions: string[]; female: boolean }) {
  const [front, back] = views[female ? 'female' : 'male'];
  const seen = (view: typeof front | typeof back) => regions.filter(slug => view[1].some(region => region.slug === slug)).length;
  const [, artwork, viewBox] = seen(back) > seen(front) ? back : front;
  const [x, y] = viewBox.split(' ').map(Number);
  const lower = regions.filter(slug => LOWER.includes(slug)).length > regions.length / 2;
  return <svg viewBox={`${x + 60} ${y + (lower ? 600 : 0)} 604 700`} className={lower ? 'is-lower' : undefined} aria-hidden="true">{artwork.flatMap(region => (['common', 'left', 'right'] as const).flatMap(half =>
    (region.path?.[half] ?? []).map((d, index) => <path key={`${region.slug}-${half}-${index}`} d={d} fill={regions.includes(region.slug ?? '') ? 'var(--lime)' : 'rgb(255 255 255 / .17)'}/>)))}</svg>;
}
