'use client';

import { useCallback, useId, useState, type PointerEvent, type ReactNode } from 'react';
import { measurementAxis } from '../lib/measurementChart';
import { barPath, smoothPath, zeroAxis, type Point } from '../lib/chartGeometry';
import type { AnalyticsRange } from '../lib/api';
import { Icon } from '../sections/Home/icons';
import './charts.css';

type Axis = { low: number; high: number; ticks: number[] };
const EDGE = 9, HEAD = 18; // Room for the last stop at the sides, and for a label above the highest mark.

/** Short axis numbers, such as 12.4k. */
export const compact = (value: number) => Math.abs(value) >= 1000 ? `${Number((value / 1000).toFixed(1))}k` : String(Number(value.toFixed(1)));

function useWidth() {
  const [size, setSize] = useState({ width: 0, scale: 1 });
  const ref = useCallback((node: HTMLDivElement | null) => {
    if (!node) return;
    const observer = new ResizeObserver(() => { if (node.clientWidth) setSize({ width: node.clientWidth, scale: parseFloat(getComputedStyle(document.documentElement).fontSize) / 16 }); });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return [ref, size] as const;
}

let ruler: CanvasRenderingContext2D | null = null;
/** How wide a date label is drawn, in pixels. */
function labelWidth(text: string, scale: number) {
  ruler ??= document.createElement('canvas').getContext('2d');
  if (!ruler) return text.length * 8 * scale;
  ruler.font = `${13 * scale}px Inter, system-ui, sans-serif`;
  return ruler.measureText(text).width;
}

/** Weekday names fit under seven daily bars where dates do not. */
export const dayTick = (date: Date, days: number) => date.toLocaleDateString(undefined, days <= 7 ? { weekday: 'short' } : { month: 'short', day: 'numeric' });

type Drawing = { x: (index: number) => number; y: (value: number) => number; plot: number; slot: number; bottom: number; active: number | null };
type Guide = { value: number; name?: string; kind: 'target' | 'before' | 'goal' };

/** The white card, guides, date labels and the press or hover readout that every chart shares. `label` must state every value for screen readers.
 *  `at` places line points by time (0 to 1); without it they are evenly spaced. */
function Plot({ label, ticks, at, tips, height, line = false, axis, guides = [], children }: { label: string; ticks: string[]; at?: number[]; tips: ReactNode[]; height: number; line?: boolean; axis: Axis; guides?: Guide[]; children: (drawing: Drawing) => ReactNode }) {
  const [ref, { width, scale }] = useWidth();
  const [active, setActive] = useState<number | null>(null);
  // At most four numbers beside the chart; more is noise.
  const shownTicks = axis.ticks.filter((_, index, all) => all.length <= 4 || (all.length - 1 - index) % 2 === 0);
  const axisWidth = Math.round(Math.max(...shownTicks.map(tick => compact(tick).length)) * 7.4 * scale + 10);
  const count = ticks.length, plot = Math.max(1, width - axisWidth), slot = plot / count, bottom = HEAD + height;
  // Lines run from edge to edge; bars sit in the middle of equal slots.
  const x = (index: number) => line ? count === 1 ? EDGE : EDGE + (at?.[index] ?? index / (count - 1)) * (plot - EDGE * 2) : (index + 0.5) * slot;
  const y = (value: number) => bottom - (value - axis.low) / (axis.high - axis.low) * height;
  const pick = (event: PointerEvent<HTMLDivElement>) => {
    const px = event.clientX - event.currentTarget.firstElementChild!.getBoundingClientRect().left;
    let next = 0;
    for (let index = 1; index < count; index++) if (Math.abs(x(index) - px) < Math.abs(x(next) - px)) next = index;
    // A second tap on the same point closes its readout.
    setActive(current => event.type === 'pointerdown' && event.pointerType !== 'mouse' && current === next ? null : next);
  };
  const widths = width ? ticks.map(tick => labelWidth(tick, scale)) : [], tickWidth = Math.max(0, ...widths), middle = Math.floor((count - 1) / 2);
  const room = (index: number) => x(index) - x(0) > tickWidth * 1.6 && x(count - 1) - x(index) > tickWidth * 1.6;
  const dates = count <= 7 && !at && (line ? tickWidth * 1.5 < slot : widths.every((size, index) => !index || (size + widths[index - 1]) / 2 + 5 < slot)) ? ticks.map((_, index) => index) : [...new Set(room(middle) ? [0, middle, count - 1] : [0, count - 1])];
  const index = active !== null && active < count ? active : null;
  return <div className="ch-plot" role="img" aria-label={label} style={{ '--ch-h': `${bottom}px` } as object} onPointerDown={pick} onPointerMove={pick} onPointerLeave={event => { if (event.pointerType === 'mouse') setActive(null); }}>
    <div className="ch-area" ref={ref}>{width > 0 && <>
      <svg className="ch-marks" width={width} height={bottom + 1} aria-hidden="true">
        {axis.ticks.map(tick => <line key={tick} className={tick === axis.ticks.at(-1) ? 'ch-base' : 'ch-guide'} x1={0} x2={plot} y1={y(tick)} y2={y(tick)}/>)}
        {shownTicks.map(tick => <text key={tick} className="ch-num" x={width} y={y(tick)} dy=".34em" textAnchor="end">{compact(tick)}</text>)}
        {children({ x, y, plot, slot, bottom, active: index })}
        {guides.map(guide => <g key={guide.kind} className={`ch-ref is-${guide.kind}`}><line x1={0} x2={plot} y1={y(guide.value)} y2={y(guide.value)}/>{guide.name && <text x={0} y={y(guide.value) - 6}>{guide.name}</text>}</g>)}
      </svg>
      {index !== null && <div className="ch-tip" style={{ left: Math.max(76, Math.min(width - 76, x(index))) }}>{tips[index]}</div>}
      <div className="ch-x" aria-hidden="true">{dates.map(at => <span key={at} style={{ left: line && at === 0 || count > 7 && at === 0 ? 0 : x(at), translate: at === 0 && (line || count > 7) ? '0' : at === count - 1 && (line || count > 7) ? `calc(-100% + ${line ? EDGE : Math.round(slot / 2)}px)` : '-50%' }}>{ticks[at]}</span>)}</div>
    </>}</div>
  </div>;
}

/** The latest reading: a stop on the path, as on the Coach page. */
const Stop = ({ at: [cx, cy], r = 6 }: { at: Point; r?: number }) => <circle className="ch-stop" cx={cx} cy={cy} r={r}/>;

export type LinePoint = { tick: string; tip: string; value: number; time?: number };
/** One measure over time. `goal` draws a line to reach when it is close enough to share the scale. */
export function TrendLine({ points, label, unit, height = 150, dots = points.length <= 12, goal }: { points: LinePoint[]; label: string; unit: string; height?: number; dots?: boolean; goal?: number }) {
  const fill = useId(), values = points.map(point => point.value), low = Math.min(...values), high = Math.max(...values);
  // A goal far away would press the whole line flat.
  const reach = Math.max(high - low, high * 0.015), near = goal !== undefined && goal > 0 && goal >= low - reach && goal <= high + reach;
  const axis = measurementAxis(near ? [...values, goal] : values);
  if (!axis) return null;
  const first = points[0].time, last = points.at(-1)!.time;
  const at = first !== undefined && last !== undefined && last > first ? points.map(point => (point.time! - first) / (last - first)) : undefined;
  return <Plot line label={label} axis={axis} ticks={points.map(point => point.tick)} at={at} height={height} guides={near ? [{ value: goal, name: `Goal ${goal} ${unit}`, kind: 'goal' }] : []}
    tips={points.map(point => <><b>{Number(point.value.toFixed(2)).toLocaleString()} {unit}</b><span>{point.tip}</span></>)}>
    {({ x, y, bottom, active }) => {
      const path = points.map((point, index): Point => [x(index), y(point.value)]), curve = smoothPath(path), end = path.length - 1;
      return <>
        <defs><linearGradient id={fill} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="var(--green)" stopOpacity=".2"/><stop offset="1" stopColor="var(--green)" stopOpacity="0"/></linearGradient></defs>
        <g className="ch-draw">
          <path d={`${curve}L${path[end][0]} ${bottom}L${path[0][0]} ${bottom}Z`} fill={`url(#${fill})`}/>
          <path className="ch-line" d={curve}/>
          {dots && path.slice(0, -1).map(([cx, cy], index) => <circle key={index} className="ch-point" cx={cx} cy={cy} r={3}/>)}
        </g>
        {active !== null && <line className="ch-cursor" x1={path[active][0]} x2={path[active][0]} y1={HEAD - 8} y2={bottom}/>}
        <Stop at={path[active ?? end]}/>
      </>;
    }}
  </Plot>;
}

export function MultiLine({ ticks, series, height = 200 }: { ticks: string[]; series: { label: string; color: string; values: number[] }[]; height?: number }) {
  return <Plot line axis={zeroAxis(Math.max(...series.flatMap(line => line.values)))} label={`Daily trend from ${ticks[0]} to ${ticks.at(-1)}: ${series.map(line => `${line.values.reduce((sum, value) => sum + value, 0)} ${line.label.toLowerCase()}`).join(', ')}.`} ticks={ticks}
    tips={ticks.map((tick, index) => <><b>{tick}</b>{series.map(line => <span key={line.label}><i style={{ background: line.color }}/>{line.label}: {line.values[index]}</span>)}</>)} height={height}>
    {({ x, y, bottom, active }) => <>
      {active !== null && <line className="ch-cursor" x1={x(active)} x2={x(active)} y1={HEAD - 8} y2={bottom}/>}
      {series.map(line => <path key={line.label} className="ch-line" style={{ stroke: line.color }} d={smoothPath(line.values.map((value, index): Point => [x(index), y(value)]))}/>)}
    </>}
  </Plot>;
}

/** Shape of a trend only; the numbers beside it carry the values. */
export function Spark({ values, width = 112, height = 40 }: { values: number[]; width?: number; height?: number }) {
  const low = Math.min(...values), high = Math.max(...values), span = high - low || 1;
  const path = values.map((value, index): Point => [5 + index * (width - 10) / Math.max(1, values.length - 1), high === low ? height / 2 : 5 + (high - value) / span * (height - 10)]);
  return <svg className="ch-spark" width={width} height={height} aria-hidden="true"><path className="ch-line" d={smoothPath(path)}/><Stop at={path.at(-1)!} r={3.5}/></svg>;
}

export type Bar = { tick: string; tip: ReactNode; value: number; rest?: number; tone?: 'main' | 'soft' | 'over' };
/** Amounts per day or week. The caller's key names `target` and `previousTarget`. `rest` stacks a quiet remainder on top. `best` names the tallest bar and quietens the others. */
export function Bars({ bars, label, height = 150, target, previousTarget, best = false }: { bars: Bar[]; label: string; height?: number; target?: number; previousTarget?: number; best?: boolean }) {
  const axis = zeroAxis(Math.max(target ?? 0, previousTarget ?? 0, ...bars.map(bar => bar.value + (bar.rest ?? 0))));
  const top = Math.max(...bars.map(bar => bar.value)), peak = best && top > 0 && bars.filter(bar => bar.value > 0).length > 1 ? bars.findIndex(bar => bar.value === top) : -1;
  const guides: Guide[] = [];
  if (previousTarget !== undefined && previousTarget !== target) guides.push({ value: previousTarget, kind: 'before' });
  if (target !== undefined) guides.push({ value: target, kind: 'target' });
  return <Plot label={label} axis={axis} ticks={bars.map(bar => bar.tick)} tips={bars.map(bar => bar.tip)} height={height} guides={guides}>
    {({ x, y, plot, slot, bottom, active }) => {
      const width = Math.min(26, Math.max(2.5, slot * 0.62)), radius = Math.min(7, width / 2);
      return <>{bars.map((bar, index) => {
        const left = x(index) - width / 2, rest = bar.rest ?? 0, split = y(bar.value), tone = bar.tone ?? (peak >= 0 && index !== peak ? 'soft' : 'main');
        if (!bar.value && !rest) return width > 4 && <circle key={index} className="ch-none" cx={x(index)} cy={bottom - 4} r={2}/>;
        return <g key={index} className={`ch-bar is-${tone}${active !== null && active !== index ? ' is-quiet' : ''}`}>
          {bar.value > 0 && <path d={barPath(left, Math.min(split, bottom - 2), width, bottom, rest ? 0 : radius)}/>}
          {rest > 0 && <path className="ch-rest" d={barPath(left, y(bar.value + rest), width, split - (bar.value ? 2 : 0), radius)}/>}
        </g>;
      })}
      {peak >= 0 && <text className="ch-peak" x={Math.max(14, Math.min(plot - 14, x(peak)))} y={y(top) - 6} textAnchor="middle">{compact(top)}</text>}</>;
    }}
  </Plot>;
}

/** The sets of one exercise, a bar each. The row beside it says the numbers. */
export function SetBars({ values }: { values: number[] }) {
  const top = Math.max(...values, 1);
  return <span className="ch-sets" aria-hidden="true">{values.slice(0, 8).map((value, index) => <i key={index} className={value === top ? 'is-top' : undefined} style={{ height: `${Math.max(18, value / top * 100)}%` }}/>)}</span>;
}

/** Parts of a whole as one bar. The list beside or below it names each part and carries the number. */
export function PartsBar({ parts, label }: { parts: { value: number; color: string }[]; label: string }) {
  return <div className="ch-parts" role="img" aria-label={label}>{parts.filter(part => part.value > 0).map(part => <i key={part.color} style={{ flexGrow: part.value, background: part.color }}/>)}</div>;
}

/** Named shares, longest bar first in the eye: easier to compare than the corners of a radar. */
export function ShareBars({ rows, label }: { rows: { label: string; share: number }[]; label: string }) {
  const top = Math.max(1, ...rows.map(row => row.share));
  return <dl className="ch-shares" aria-label={label}>{rows.map(row => <div key={row.label}><dt>{row.label}</dt><dd><span className="ch-meter" aria-hidden="true"><i style={{ width: `${row.share / top * 100}%` }}/></span><b>{Math.round(row.share)}%</b></dd></div>)}</dl>;
}

export function Delta({ change, unit = '', suffix = 'from the previous period' }: { change: number | null; unit?: string; suffix?: string }) {
  if (change === null) return <p className="ch-delta">No earlier period to compare</p>;
  return <p className="ch-delta"><Icon name={change > 0 ? 'arrow-up' : change < 0 ? 'arrow-down' : 'minus'} size={16}/><b>{change === 0 ? 'No change' : `${Math.abs(change).toLocaleString()}${unit}`}</b> {suffix}</p>;
}

const RANGES: [AnalyticsRange, string][] = [['7D', '7 days'], ['30D', '30 days'], ['90D', '90 days'], ['1Y', '1 year']];
export function RangeSwitch({ value, onChange, label, children }: { value: AnalyticsRange | null; onChange: (range: AnalyticsRange) => void; label: string; children?: ReactNode }) {
  return <div className="ch-range"><div className="k-seg" role="group" aria-label={label}>{RANGES.map(([range, name]) => <button type="button" key={range} aria-label={name} aria-pressed={value === range} onClick={() => onChange(range)}>{range}</button>)}{children}</div></div>;
}
