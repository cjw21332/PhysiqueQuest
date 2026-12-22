import type { AnalyticsRange } from './api';

export function localDateString(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function localDate(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [year, month, day] = value.split('-').map(Number);
  const result = new Date(year, month - 1, day);
  return result.getFullYear() === year && result.getMonth() === month - 1 && result.getDate() === day ? result : null;
}

/** The last 7, 30, 91 or 364 days, today included: the same spans as the analytics endpoints. */
export function recentRange(range: AnalyticsRange, now: Date): { start: Date; end: Date } {
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate()), start = new Date(end);
  start.setDate(start.getDate() + 1 - { '7D': 7, '30D': 30, '90D': 91, '1Y': 364 }[range]);
  return { start, end };
}

export function endOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 23, 59, 59, 999);
}

export function validCustomRange(from: string, to: string, account: string, today: string): boolean {
  return Boolean(localDate(account) && localDate(today) && localDate(from) && localDate(to) && account <= today && from >= account && from <= to && to <= today);
}
