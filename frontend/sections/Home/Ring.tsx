import type { ReactNode } from 'react';

const GAP = 3; // Space between the round ends of two parts, in the ring's own units.

/** Progress ring. Each part is a share of the whole circle (0 to 1); several parts get gaps between them.
 *  The drawing is hidden from screen readers, so the caller gives the ring or its text a label. */
export default function Ring({ parts, size = 104, stroke = 12, children }: { parts: { share: number; color?: string }[]; size?: number; stroke?: number; children?: ReactNode }) {
  const radius = (size - stroke) / 2, length = 2 * Math.PI * radius;
  const shown = parts.filter(part => part.share > 0), total = shown.reduce((sum, part) => sum + part.share, 0), scale = total > 1 ? 1 / total : 1;
  let start = 0;
  return <span className="k-ring" style={{ width: `${size / 16}rem`, height: `${size / 16}rem` }}>
    <svg viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
      <circle cx={size / 2} cy={size / 2} r={radius} strokeWidth={stroke}/>
      {shown.map((part, index) => {
        const arc = part.share * scale * length, from = start;
        start += arc;
        // A round end reaches half a stroke past its line, so each part is drawn that much shorter.
        const drawn = shown.length > 1 ? Math.max(arc - stroke - GAP, .01) : arc;
        return <circle key={index} cx={size / 2} cy={size / 2} r={radius} strokeWidth={stroke} strokeLinecap="round" style={{ stroke: part.color ?? 'var(--green)' }}
          strokeDasharray={`${drawn} ${length}`} strokeDashoffset={-(from + (arc - drawn) / 2)}/>;
      })}
    </svg>
    {children !== undefined && <span>{children}</span>}
  </span>;
}
