'use client';
import { useState } from 'react';
import { Icon } from '../Home/icons';
import { formatLocalDate } from '../../lib/localDate.mjs';

const DAY = 86400000;
/** Matches the server: meals and water can be back-filled up to 30 days. */
export const BACKFILL_DAYS = 30;
const parse = (date: string) => new Date(`${date}T12:00:00`);
export const shiftDay = (date: string, days: number) => formatLocalDate(new Date(parse(date).getTime() + days * DAY));
const label = (date: string, today: string) => date === today ? 'Today' : date === shiftDay(today, -1) ? 'Yesterday' : parse(date).toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' });

/** Day-by-day navigation for the food log: arrows step a day, the day's name opens its week, future days stay locked. */
export default function DayPicker({ day, onDay, loggedDays }: { day: string; onDay: (day: string) => void; loggedDays: Set<string> }) {
  const [open, setOpen] = useState(false);
  const today = formatLocalDate();
  const oldest = shiftDay(today, -BACKFILL_DAYS);
  const weekStart = shiftDay(day, -((parse(day).getDay() + 6) % 7));
  const week = Array.from({ length: 7 }, (_, i) => shiftDay(weekStart, i));
  return <section className="sn-days" aria-label="Choose the day to log">
    <div className="sn-day-head">
      <button type="button" className="k-icon" aria-label="Previous day" disabled={day <= oldest} onClick={() => onDay(shiftDay(day, -1))}><Icon name="chevron-left" size={22}/></button>
      <button type="button" className="sn-day-name" aria-expanded={open} aria-controls="sn-day-week" onClick={() => setOpen(value => !value)}><span aria-live="polite">{label(day, today)}</span><Icon name="chevron-down" size={16}/></button>
      <button type="button" className="k-icon" aria-label="Next day" disabled={day >= today} onClick={() => onDay(shiftDay(day, 1))}><Icon name="chevron-right" size={22}/></button>
    </div>
    {open && <div id="sn-day-week" className="sn-day-week" role="group" aria-label="This week">
      {week.map(date => {
        const locked = date > today || date < oldest;
        return <button type="button" key={date} disabled={locked} aria-pressed={date === day} className={`sn-day${date === today ? ' today' : ''}`} onClick={() => { onDay(date); setOpen(false); }} aria-label={`${parse(date).toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' })}${loggedDays.has(date) ? ', meals logged' : ''}`}>
          <small>{parse(date).toLocaleDateString([], { weekday: 'short' }).slice(0, 3)}</small>
          <b>{parse(date).getDate()}</b>
          <i aria-hidden="true" className={loggedDays.has(date) ? 'logged' : ''}/>
        </button>;
      })}
    </div>}
    {day !== today && <button type="button" className="k-text" onClick={() => onDay(today)}><Icon name="calendar" size={15}/> Back to today</button>}
  </section>;
}
