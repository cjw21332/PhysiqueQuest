'use client';
import { useNutrition } from '../../hooks/useNutrition';
import { useSoreReports } from '../../hooks/useSoreReports';
import { useWorkoutHistory } from '../../hooks/useWorkoutHistory';
import { formatLocalDate } from '../../lib/localDate.mjs';
import { dayLabel, weekCheckIn } from '../../lib/weekCheckIn';
import { IconTile } from '../../components/Tone';
import { Icon } from '../Home/icons';
import { planTargets } from '../Scan/DietaryPlan';

/** Last week in brief and one change, folded below the day's exercises. Hidden until the workouts are really known. */
export default function WeekCheckIn({ plannedDays }: { plannedDays: number }) {
  const { workouts, workoutLoading, workoutError } = useWorkoutHistory();
  const { meals, dietaryPlan, loading, error } = useNutrition();
  const { reports } = useSoreReports();
  if (workoutLoading || workoutError || loading) return null;
  const week = weekCheckIn({ today: formatLocalDate(), workouts, plannedDays, meals: error ? null : meals, targets: dietaryPlan && planTargets(dietaryPlan), sore: reports });
  if (!week) return null;
  return <section aria-labelledby="ch-checkin-title"><details className="ch-more-fold">
    <summary className="k-row"><IconTile name="calendar-check" tone="green"/><span className="k-grow"><strong id="ch-checkin-title" role="heading" aria-level={3}>Weekly check-in</strong><small>{week.change}</small></span><Icon name="chevron-down" size={20}/></summary>
    <div>
      <p className="k-note">{dayLabel(week.from)} to {dayLabel(week.to)}</p>
      <dl><div><dt>Workouts</dt><dd>{week.workouts}</dd></div><div><dt>Form</dt><dd>{week.form}</dd></div><div><dt>Food</dt><dd>{week.food}</dd></div></dl>
      <h4>One change this week</h4>
      <p><b>{week.change}.</b> {week.why}</p>
    </div>
  </details></section>;
}
