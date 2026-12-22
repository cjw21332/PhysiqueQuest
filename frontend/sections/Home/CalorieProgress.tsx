export default function CalorieProgress({ calories, target, detailed = false, partial = false, line = false }: { calories: number | null; target: number; detailed?: boolean; partial?: boolean; line?: boolean }) {
  if (line && calories === null) return <div className="home-calorie-progress hm-bar"/>;
  if (calories === null) return <div className="calorie-circle">Calories incomplete</div>;
  const percent = target > 0 ? Math.min(100, Math.max(0, calories / target * 100)) : 0;
  const label = `${Math.round(calories)} of ${target} calories logged${partial ? ', known values only' : ''}`;
  if (line) return <div className="home-calorie-progress hm-bar" role="img" aria-label={label}><span style={{ width: `${percent}%` }}/></div>;
  return <div className="calorie-circle home-calorie-progress" role="img" aria-label={label}>
    <svg className="circle-svg" viewBox="0 0 100 100" aria-hidden="true">
      <circle cx="50" cy="50" r="45" className="circle-bg"/>
      <circle cx="50" cy="50" r="45" className="circle-progress" strokeDasharray={2 * Math.PI * 45} strokeDashoffset={2 * Math.PI * 45 * (1 - percent / 100)}/>
    </svg>
    <div className="circle-content"><div className="calorie-amount">{detailed ? Math.round(calories).toLocaleString() : calories >= 1000 ? `${(calories / 1000).toFixed(1)}k` : Math.round(calories)}</div><div className="calorie-goal">{partial ? 'known kcal' : `of ${target.toLocaleString()}${detailed ? ' kcal' : ''}`}</div></div>
  </div>;
}
