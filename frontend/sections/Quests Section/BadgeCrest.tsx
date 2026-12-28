import { useId } from 'react';
import { Award, CalendarCheck, CalendarDays, ChartPie, ChevronsUp, Crown, Droplet, Dumbbell, Flame, Layers, ListChecks, Moon, Mountain, RotateCcw, ScrollText, Shapes, ShieldCheck, Sunrise, Swords, TrendingUp, Trophy, Weight, Zap, type LucideIcon } from 'lucide-react';
import { BADGE_CATEGORIES, TIER_ART, badgeArt, badgeMeta } from './badgeCatalog';

const ICONS: Record<string, LucideIcon> = { Award, CalendarCheck, CalendarDays, ChartPie, ChevronsUp, Crown, Droplet, Dumbbell, Flame, Layers, ListChecks, Moon, Mountain, RotateCcw, ScrollText, Shapes, ShieldCheck, Sunrise, Swords, TrendingUp, Trophy, Weight, Zap };
/** Symbols with a soft inner fill. */
const FILLED = new Set(['Flame', 'Droplet', 'Zap', 'Crown', 'Moon', 'Weight', 'Mountain', 'Trophy']);

/**
 * The badge: the frame's shape and metal show how hard it was, the colour and symbol what it was for, the number the milestone.
 * Locked badges are the same shape, flat and pale. `size` is in CSS pixels. `bare` leaves the number out for the share image,
 * which draws it on the canvas because an SVG loaded as a picture cannot use the page's font.
 */
export default function BadgeCrest({ id, earned, size = 88, bare = false }: { id: string; earned: boolean; size?: number; bare?: boolean }) {
  const uid = `bc${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const { category, tier } = badgeMeta(id), { symbol, num } = badgeArt(id), { d, metal } = TIER_ART[tier];
  const top = tier === 'legendary', inset = top ? .66 : .8, inner = top ? TIER_ART.common.d : d, shift = (1 - inset) * 100;
  const Glyph = ICONS[symbol] ?? Award, scale = num ? 2.7 : 3.35;
  const mark = (color: string, dy: number, opacity?: number) => <g color={color} opacity={opacity} transform={`translate(${num ? 68 : 60} ${(num ? 44 : 60) + dy}) scale(${scale})`}><Glyph size={24} strokeWidth={2.3} fill={FILLED.has(symbol) ? 'currentColor' : 'none'} fillOpacity={.28}/></g>;
  const digits = (color: string, y: number, opacity?: number) => num && !bare && <text x="100" y={y} textAnchor="middle" fontFamily="Inter, system-ui, sans-serif" fontSize={(num.length > 3 ? 36 : num.length > 2 ? 42 : 50) * (top ? .88 : 1)} fontWeight="800" letterSpacing="-1.5" fill={color} opacity={opacity}>{num}</text>;
  const frame = (children: React.ReactNode) => <svg className={`badge-crest badge-crest-${category} badge-tier-${tier} ${earned ? 'is-earned' : 'is-locked'}`} viewBox="0 0 200 200" width={size} height={size} aria-hidden="true" focusable="false">{children}</svg>;
  const shrink = `translate(${shift} ${shift}) scale(${inset})`;
  if (!earned) return frame(<>
    <path d={d} fill="#e6e0d4"/>
    <g transform={shrink}><path d={inner} fill="#f1ede4"/></g>
    {mark('#b5ad9d', 0)}{digits('#b5ad9d', 154)}
  </>);
  const [hi, lo] = BADGE_CATEGORIES.find(family => family.id === category)!.field;
  return frame(<>
    <defs>
      <linearGradient id={`${uid}m`} x1=".12" y1="0" x2=".88" y2="1"><stop stopColor={metal[0]}/><stop offset=".38" stopColor={metal[1]}/><stop offset=".62" stopColor={metal[2]}/><stop offset=".84" stopColor={metal[3]}/><stop offset="1" stopColor={metal[1]}/></linearGradient>
      <linearGradient id={`${uid}e`} x1=".88" y1="1" x2=".12" y2="0"><stop stopColor={metal[0]}/><stop offset=".5" stopColor={metal[1]}/><stop offset="1" stopColor={metal[2]}/></linearGradient>
      <radialGradient id={`${uid}f`} cx=".5" cy=".18" r=".95"><stop stopColor={hi}/><stop offset="1" stopColor={lo}/></radialGradient>
      <clipPath id={`${uid}c`}><path d={inner}/></clipPath>
    </defs>
    <path d={d} fill={`url(#${uid}m)`}/>
    {top ? <><circle cx="100" cy="100" r="72" fill="#7a4d06"/><circle cx="100" cy="100" r="69" fill="#c4e84b"/></>
      : <g transform="translate(14 14) scale(.86)"><path d={d} fill={`url(#${uid}e)`}/></g>}
    <g transform={shrink}><path d={inner} fill={`url(#${uid}f)`}/><g clipPath={`url(#${uid}c)`}><path d="M-10 -10 H210 V62 C150 92 60 92 -10 62Z" fill="#fff" opacity=".11"/></g></g>
    {mark('#000', 3.5, .28)}{mark('#fff', 0)}
    {digits('#000', 157, .28)}{digits('#fff', 154)}
  </>);
}
