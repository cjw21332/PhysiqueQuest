'use client';
// The only file that imports the chart library; Charts.tsx loads it on demand.
import { BarChart, LineChart, PieChart, RadarChart } from 'react-gifted-charts';

export type Axis = { low: number; high: number; ticks: number[] };
type Frame = { width: number; height: number; axisWidth: number; axis: Axis; format: (value: number) => string };
export const EDGE = 8;

const frame = ({ width, height, axisWidth, axis, format }: Frame) => ({
  width: width - axisWidth, height, maxValue: axis.high - axis.low, noOfSections: axis.ticks.length - 1, yAxisLabelTexts: [...axis.ticks].reverse().map(format),
  yAxisLabelWidth: axisWidth, yAxisTextStyle: { color: 'var(--muted)', fontSize: 'var(--t-cap)', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' } as object,
  yAxisThickness: 0, xAxisThickness: 1, xAxisColor: 'var(--line)', rulesType: 'dashed', rulesColor: 'var(--line)', dashWidth: 3, dashGap: 5,
  xAxisLabelsHeight: 0, disableScroll: true, endSpacing: 0, overflowTop: 6,
});

export function LineMarks({ lines, colors, dots = true, bare = false, ...rest }: Frame & { lines: number[][]; colors: string[]; dots?: boolean; bare?: boolean }) {
  const [data, data2, data3] = lines.map(line => line.map(value => ({ value: value - rest.axis.low })));
  const plot = rest.width - rest.axisWidth;
  // One segment per whole line. Without it, version 0.0.13 animates every new line to a leftover made-up shape for a second.
  const [whole, whole2, whole3] = lines.map(line => [{ startIndex: 0, endIndex: line.length - 1 }]);
  return <LineChart lineSegments={whole} lineSegments2={whole2} lineSegments3={whole3} {...frame(rest)} data={data} data2={data2} data3={data3} color1={colors[0]} color2={colors[1]} color3={colors[2]} thickness={2}
    initialSpacing={EDGE} spacing={(plot - EDGE * 2) / Math.max(1, data.length - 1)} hideDataPoints={!dots} dataPointsRadius={4} dataPointsColor={colors[0]}
    hideRules={bare} hideYAxisText={bare} {...(bare ? { xAxisThickness: 0 } : {})}/>;
}

/** `rest` stacks a muted remainder above the accent part of each bar. */
// Version 0.0.13 applies initialSpacing twice, so a quarter of the gap centres each bar in its slot.
export function BarMarks({ bars, target, previousTarget, ...rest }: Frame & { bars: { value: number; rest?: number; color?: string }[]; target?: number; previousTarget?: number }) {
  const slot = (rest.width - rest.axisWidth) / bars.length, barWidth = Math.min(28, Math.max(2, slot * 0.64)), radius = Math.min(4, barWidth / 2);
  const top = { borderTopLeftRadius: radius, borderTopRightRadius: radius };
  const line = (color: string, dashed: boolean) => ({ color, thickness: 2, type: dashed ? 'dashed' : 'solid', dashWidth: 4, dashGap: 4 });
  return <BarChart {...frame(rest)} barWidth={barWidth} spacing={slot - barWidth} initialSpacing={(slot - barWidth) / 4}
    stackData={bars.map(bar => {
      const both = bar.value > 0 && (bar.rest ?? 0) > 0;
      const stacks = [{ value: bar.value, color: bar.color ?? 'var(--green)', ...(both ? {} : top) }, { value: bar.rest ?? 0, color: 'var(--chart-rest)', ...(both ? { marginBottom: 2 } : {}), ...top }].filter(part => part.value > 0);
      return { stacks: stacks.length ? stacks : [{ value: 0, color: 'transparent' }] };
    })}
    {...(target === undefined ? {} : { showReferenceLine1: true, referenceLine1Position: target, referenceLine1Config: line('var(--ink)', false) })}
    {...(previousTarget === undefined ? {} : { showReferenceLine2: true, referenceLine2Position: previousTarget, referenceLine2Config: line('var(--muted)', true) })}/>;
}

export function DonutMarks({ parts, size }: { parts: { value: number; color: string }[]; size: number }) {
  return <PieChart donut data={parts.filter(part => part.value > 0)} radius={size / 2} innerRadius={size / 2 - 18} innerCircleColor="var(--surface)" strokeWidth={2} strokeColor="var(--surface)"/>;
}

// No startAngle: version 0.0.13 turns the shape by it but not the labels, which would name the wrong corners.
// The label offset is in data units, so it is a share of the largest value.
export function RadarMarks({ values, labels, size }: { values: number[]; labels: string[]; size: number }) {
  return <RadarChart data={values} labels={labels} maxValue={Math.max(1, ...values)} noOfSections={3} chartSize={size} labelsPositionOffset={Math.max(1, ...values) * 0.5}
    labelConfig={{ fontSize: 12, stroke: 'var(--ink)', fontWeight: '600', fontFamily: 'inherit' }}
    gridConfig={{ stroke: 'var(--line)', strokeWidth: 1, strokeDashArray: [3, 5], fill: 'none', showGradient: false, opacity: 0 }} asterLinesConfig={{ stroke: 'var(--line)', strokeWidth: 1 }}
    polygonConfig={{ stroke: 'var(--green)', strokeWidth: 2, fill: 'rgb(11 93 66 / .16)', opacity: 1, showGradient: false }}/>;
}
