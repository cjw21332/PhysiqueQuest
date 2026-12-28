'use client';

import { TrendLine } from '../../components/Charts';
import type { ProgressRecord } from '../../lib/api';

const numberLabel = (value: number) => String(Number(value.toFixed(2)));

export default function MeasurementChart({ entries, label, unit, goal }: { entries: ProgressRecord[]; label: string; unit: string; goal?: number }) {
  const points = entries.map(entry => ({ value: entry.value, time: new Date(entry.measuredAt ?? entry.date ?? '').getTime() })).filter(entry => Number.isFinite(entry.time) && Number.isFinite(entry.value)).sort((a, b) => a.time - b.time);
  if (!points.length) return null;
  const at = (time: number) => new Date(time).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  // One point per recording day: that day's latest reading.
  const daily = [...new Map(points.map(point => [new Date(point.time).toDateString(), point])).values()];
  const years = new Set(daily.map(point => new Date(point.time).getFullYear())).size > 1;
  return <TrendLine unit={unit} goal={goal} label={`${label} trend in ${unit}. ${points.map(point => `${at(point.time)}: ${numberLabel(point.value)} ${unit}`).join('; ')}`}
    points={daily.map(point => ({ value: point.value, time: point.time, tip: at(point.time), tick: new Date(point.time).toLocaleDateString(undefined, { month: 'short', day: 'numeric', ...(years ? { year: '2-digit' } : {}) }) }))}/>;
}
