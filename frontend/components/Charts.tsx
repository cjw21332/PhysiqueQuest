'use client';

import dynamic from 'next/dynamic';
import { useCallback, useState, type PointerEvent, type ReactNode } from 'react';
import { measurementAxis } from '../lib/measurementChart';
import type { AnalyticsRange } from '../lib/api';
import { Icon } from '../sections/Home/icons';
import './charts.css';

const EDGE = 8; // The same inset as in chartMarks.tsx, which is not imported here so that it stays out of the first load.
const LineMarks = dynamic(() => import('./chartMarks').then(file => file.LineMarks), { ssr: false });
const BarMarks = dynamic(() => import('./chartMarks').then(file => file.BarMarks), { ssr: false });
const DonutMarks = dynamic(() => import('./chartMarks').then(file => file.DonutMarks), { ssr: false });
const RadarMarks = dynamic(() => import('./chartMarks').then(file => file.RadarMarks), { ssr: false });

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

/** Weekday names fit under seven daily bars where dates do not. */
export const dayTick = (date: Date, days: number) => date.toLocaleDateString(undefined, days <= 7 ? { weekday: 'short' } : { month: 'short', day: 'numeric' });

/** Width, date labels and the press or hover tooltip shared by line and bar charts. `label` must state every value for screen readers. */
function Plot({ label, ticks, tips, height, inset, children }: { label: string; ticks: string[]; tips: ReactNode[]; height: number; inset: number; children: (width: number, axisWidth: number) => ReactNode }) {
  const [ref, { width, scale }] = useWidth();
  const axisWidth = Math.round(42 * Math.min(1.6, scale));
  const [active, setActive] = useState<number | null>(null);
  const count = ticks.length, plot = width - axisWidth;
  // Lines run from edge to edge; bars sit in the middle of equal slots.
  const x = (index: number) => axisWidth + (inset ? count === 1 ? inset : inset + index * (plot - inset * 2) / (count - 1) : (index + 0.5) * plot / count);
  const pick = (event: PointerEvent<HTMLDivElement>) => {
    const at = event.clientX - event.currentTarget.getBoundingClientRect().left - axisWidth;
    const next = Math.max(0, Math.min(count - 1, inset ? Math.round((at - inset) / Math.max(1, plot - inset * 2) * (count - 1)) : Math.floor(at / plot * count)));
    // A second tap on the same point closes its tooltip.
    setActive(current => event.type === 'pointerdown' && event.pointerType !== 'mouse' && current === next ? null : next);
  };
  const tickWidth = Math.max(0, ...ticks.map(tick => tick.length)) * 7 * scale, middle = Math.floor((count - 1) / 2);
  const shown = count <= 7 && tickWidth * (inset ? 1.4 : 1) < plot / count ? ticks.map((_, index) => index)
    // The first label starts at the edge, so the middle one needs one and a half label widths of room.
    : [...new Set(x(middle) - x(0) > tickWidth * 1.5 ? [0, middle, count - 1] : [0, count - 1])];
  const index = active !== null && active < count ? active : null;
  return <div className="ch-plot" ref={ref} role="img" aria-label={label} style={{ minHeight: height + 28 }} onPointerDown={pick} onPointerMove={pick} onPointerLeave={event => { if (event.pointerType === 'mouse') setActive(null); }}>
    {width > 0 && <>
      <div className="ch-marks" style={{ height: height + 22 }} aria-hidden="true">{children(width, axisWidth)}</div>
      {index !== null && <><i className="ch-cursor" style={{ left: x(index), height }}/><div className="ch-tip" style={{ left: Math.max(64, Math.min(width - 64, x(index))) }}>{tips[index]}</div></>}
      <div className="ch-x" aria-hidden="true">{shown.map(at => <span key={at} style={{ left: x(at), translate: count > 1 && at === 0 && inset ? '-8px 0' : count > 7 && at === count - 1 || inset && at === count - 1 && count > 1 ? 'calc(-100% + 8px) 0' : '-50% 0' }}>{ticks[at]}</span>)}</div>
    </>}
  </div>;
}

export type LinePoint = { tick: string; tip: string; value: number };
export function TrendLine({ points, label, unit, height = 160, dots = points.length <= 31 }: { points: LinePoint[]; label: string; unit: string; height?: number; dots?: boolean }) {
  const axis = measurementAxis(points.map(point => point.value));
  if (!axis) return null;
  return <Plot label={label} ticks={points.map(point => point.tick)} tips={points.map(point => <><b>{Number(point.value.toFixed(2)).toLocaleString()} {unit}</b><span>{point.tip}</span></>)} height={height} inset={EDGE}>
    {(width, axisWidth) => <LineMarks width={width} height={height} axisWidth={axisWidth} axis={axis} format={compact} lines={[points.map(point => point.value)]} colors={['var(--green)']} dots={dots}/>}
  </Plot>;
}

export function MultiLine({ ticks, series, height = 200 }: { ticks: string[]; series: { label: string; color: string; values: number[] }[]; height?: number }) {
  const axis = zeroAxis(Math.max(...series.flatMap(line => line.values)));
  return <Plot label={`Daily trend from ${ticks[0]} to ${ticks.at(-1)}: ${series.map(line => `${line.values.reduce((sum, value) => sum + value, 0)} ${line.label.toLowerCase()}`).join(', ')}.`} ticks={ticks}
    tips={ticks.map((tick, index) => <><b>{tick}</b>{series.map(line => <span key={line.label}><i style={{ background: line.color }}/>{line.label}: {line.values[index]}</span>)}</>)} height={height} inset={EDGE}>
    {(width, axisWidth) => <LineMarks width={width} height={height} axisWidth={axisWidth} axis={axis} format={compact} lines={series.map(line => line.values)} colors={series.map(line => line.color)} dots={false}/>}
  </Plot>;
}

/** Shape of a trend only; the numbers beside it carry the values. */
export function Spark({ values, width = 112, height = 40 }: { values: number[]; width?: number; height?: number }) {
  const low = Math.min(...values), high = Math.max(...values);
  return <span className="ch-spark" style={{ width, height: height + 8 }} aria-hidden="true"><LineMarks bare dots={false} width={width} height={height} axisWidth={0} axis={{ low: low === high ? low - 1 : low, high: low === high ? high + 1 : high, ticks: [1, 0] }} format={compact} lines={[values]} colors={['var(--green)']}/></span>;
}

/** An axis from zero with three or four whole-number steps. */
export function zeroAxis(max: number) {
  const raw = Math.max(1, max) / 3, power = 10 ** Math.floor(Math.log10(raw)), step = Math.max(1, ([1, 2, 2.5, 5, 10].find(factor => factor * power >= raw) ?? 10) * power);
  const count = Math.max(1, Math.ceil(max / step));
  return { low: 0, high: count * step, ticks: Array.from({ length: count + 1 }, (_, index) => (count - index) * step) };
}

export type Bar = { tick: string; tip: ReactNode; value: number; rest?: number; color?: string };
export function Bars({ bars, label, height = 160, target, previousTarget }: { bars: Bar[]; label: string; height?: number; target?: number; previousTarget?: number }) {
  const axis = zeroAxis(Math.max(target ?? 0, previousTarget ?? 0, ...bars.map(bar => bar.value + (bar.rest ?? 0))));
  return <Plot label={label} ticks={bars.map(bar => bar.tick)} tips={bars.map(bar => bar.tip)} height={height} inset={0}>
    {(width, axisWidth) => <BarMarks width={width} height={height} axisWidth={axisWidth} axis={axis} format={compact} bars={bars} target={target} previousTarget={previousTarget}/>}
  </Plot>;
}

export function Donut({ parts, label, children, size = 148 }: { parts: { value: number; color: string }[]; label: string; children?: ReactNode; size?: number }) {
  return <div className="ch-donut" role="img" aria-label={label} style={{ width: size, height: size }}><DonutMarks parts={parts} size={size}/><span aria-hidden="true">{children}</span></div>;
}

export function Radar({ values, labels, label, size = 200 }: { values: number[]; labels: string[]; label: string; size?: number }) {
  return <div className="ch-radar" role="img" aria-label={label}><RadarMarks values={values} labels={labels} size={size}/></div>;
}

export function Delta({ change, unit = '', suffix = 'from the previous period' }: { change: number | null; unit?: string; suffix?: string }) {
  if (change === null) return <p className="ch-delta">No earlier period to compare</p>;
  return <p className="ch-delta"><Icon name={change > 0 ? 'arrow-up' : change < 0 ? 'arrow-down' : 'minus'} size={16}/><b>{change === 0 ? 'No change' : `${Math.abs(change).toLocaleString()}${unit}`}</b> {suffix}</p>;
}

const RANGES: [AnalyticsRange, string][] = [['7D', '7 days'], ['30D', '30 days'], ['90D', '90 days'], ['1Y', '1 year']];
export function RangeSwitch({ value, onChange, label, children }: { value: AnalyticsRange | null; onChange: (range: AnalyticsRange) => void; label: string; children?: ReactNode }) {
  return <div className="ch-range"><Icon name="calendar" size={18}/><div className="k-seg" role="group" aria-label={label}>{RANGES.map(([range, name]) => <button type="button" key={range} aria-label={name} aria-pressed={value === range} onClick={() => onChange(range)}>{range}</button>)}{children}</div></div>;
}
