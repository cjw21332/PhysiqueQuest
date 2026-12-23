import { badgeMeta } from './badgeCatalog';

/** The rendered medal. Locked badges show the same relief pressed blank into the page. `size` is in CSS pixels. */
export default function BadgeCrest({ id, earned, size = 88 }: { id: string; earned: boolean; size?: number }) {
  const { category, tier } = badgeMeta(id);
  return <img className={`badge-crest badge-crest-${category} badge-tier-${tier} ${earned ? 'is-earned' : 'is-locked'}`} src={`/badges/${id}${earned ? size > 120 ? '' : '-s' : '-locked'}.webp`} width={size} height={size} alt="" loading="lazy" decoding="async" draggable={false}/>;
}
