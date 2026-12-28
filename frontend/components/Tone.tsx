import { Icon } from '../sections/Home/icons';

/** One meaning per colour; see kit.css. */
export type Tone = 'green' | 'amber' | 'sky' | 'violet' | 'red';

/** 44px coloured icon tile for the start of a row. Decoration only: the row says what it is. */
export function IconTile({ name, tone }: { name: string; tone: Tone }) {
  return <span className="k-mark" data-tone={tone} aria-hidden="true"><Icon name={name} size={22}/></span>;
}

/** Coloured card with one fact that opens its page: "12 days" shows a large 12. `note` is for words in place of a figure, such as Loading. Goes inside .k-stats. */
export function StatCard({ icon, tone, value, label, note = false, onClick }: { icon: string; tone: Tone; value: string; label: string; note?: boolean; onClick: () => void }) {
  const [, figure, rest] = /^(\d+)( .+)$/.exec(value) ?? [];
  return <button type="button" className="k-stat" data-tone={tone} onClick={onClick}><Icon name={icon} size={26}/><strong className={note ? 'is-note' : undefined}>{figure ? <>{figure}<small>{rest}</small></> : value}</strong><span>{label}</span></button>;
}
