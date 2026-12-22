import { bodyFront } from 'react-native-body-highlighter/dist/assets/bodyFront';
import { bodyBack } from 'react-native-body-highlighter/dist/assets/bodyBack';
import { bodyFemaleFront } from 'react-native-body-highlighter/dist/assets/bodyFemaleFront';
import { bodyFemaleBack } from 'react-native-body-highlighter/dist/assets/bodyFemaleBack';

/** Set counts, light to dark in one hue. */
export const LOAD_COLORS = ['#b9d6c6', '#7fb39a', '#3d8566', '#0b5d42'];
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
    return (region.path?.[half] ?? []).map((d, index) => <path key={`${region.slug}-${half}-${index}`} d={d} fill={part ? LOAD_COLORS[part.intensity - 1] : region.slug === 'hair' ? 'var(--gray-mid)' : 'var(--line)'}/>);
  }))}</svg><figcaption>{title}</figcaption></figure>)}</div>;
}
