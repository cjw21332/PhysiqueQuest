/** Who made the exercise data and demos. The open dataset's licence (CC BY 4.0) asks for this wherever they show. */
export default function ExerciseCredit({ className = 'lx-note' }: { className?: string }) {
  const link = (href: string, label: string) => <a href={href} target="_blank" rel="noreferrer">{label}</a>;
  return <p className={`${className} is-credit`}>Exercises: {link('https://ascendapi.com', 'AscendAPI')}, {link('https://github.com/laurentwu/open-exercises-dataset', 'Open Exercises Dataset')} by Laurent Wu, {link('https://creativecommons.org/licenses/by/4.0/', 'CC BY 4.0')}</p>;
}
