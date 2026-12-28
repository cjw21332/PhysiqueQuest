import { Icon } from '../sections/Home/icons';

/** One meaning per colour; see kit.css. */
export type Tone = 'green' | 'amber' | 'sky' | 'violet' | 'red';

/** 44px coloured icon tile for the start of a row. Decoration only: the row says what it is. */
export function IconTile({ name, tone }: { name: string; tone: Tone }) {
  return <span className="k-mark" data-tone={tone} aria-hidden="true"><Icon name={name} size={22}/></span>;
}

/** Coloured card with one fact that opens its page. Goes inside .k-stats. */
export function StatCard({ icon, tone, value, label, onClick }: { icon: string; tone: Tone; value: string; label: string; onClick: () => void }) {
  return <button type="button" className="k-stat" data-tone={tone} onClick={onClick}><Icon name={icon} size={26}/><strong>{value}</strong><span>{label}</span></button>;
}
