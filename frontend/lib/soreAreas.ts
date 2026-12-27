export const SORE_AREAS = ['Neck', 'Shoulder', 'Elbow', 'Wrist', 'Lower back', 'Hip', 'Knee', 'Ankle'] as const;
export type SoreArea = typeof SORE_AREAS[number] | 'Somewhere else';
export type SoreReport = { area: SoreArea; exercise: string; at: string };
type Movement = { name: string; muscle?: string };

const plain = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const OLYMPIC = 'clean|snatch|jerk|thruster|swing|burpee|muscle up|turkish|get up|bear crawl|handstand|planche';
/** Bodyweight on straight arms or hanging from them. */
const ON_ARMS = 'facing dog|inchworm|rollout|roll out|wheel|front lever|back lever|chin|l sit|ring|rings|suspended|parallel bars|sphinx|reverse plank|archer';
const LEGS = 'squat|lunge|leg press|step up|split|pistol|sled|jump|hop|skip|run|sprint|jack|burpee|box|climber|bike|cycle|elliptical|stair|walk|treadmill|quick feet|knee bend|kick|thruster|clean|snatch|jerk';
/** Movements that load each area. Wide on purpose: hiding a harmless exercise costs less than offering a painful one. */
const LOADS: Record<typeof SORE_AREAS[number], RegExp> = {
  Neck: new RegExp(`\\b(?:neck|shrug|upright row|sit up|situp|crunch|overhead|military|headstand|behind|good morning|barbell[a-z ]*squat|back squat|${OLYMPIC})|levator|sternocleido|trap`),
  Shoulder: new RegExp(`press|push ?up|\\b(?:dip|dips|fly|flye|flyes|raise|upright row|overhead|pull ?up|chin ?up|pull ?down|pullover|plank|arnold|throw|slam|rope|muscle up|rear delt|rotation|carry|${ON_ARMS}|${OLYMPIC})|delt|shoulder|rotator|pector|chest|lat\\b|lats\\b`),
  Elbow: new RegExp(`press|push ?up|(?<!leg )curl|triceps|biceps|skull|kickback|\\b(?:dip|dips|row|rows|pull ?up|chin ?up|pull ?down|push ?down|extension|throw|plank|${ON_ARMS}|${OLYMPIC})|forearm|brachi|wrist`),
  Wrist: new RegExp(`press|push ?up|(?<!leg )curl|plank|wrist|\\b(?:dip|dips|front squat|climber|row|rows|pull ?up|chin ?up|deadlift|crawl|carry|${ON_ARMS}|${OLYMPIC})|forearm|grip`),
  'Lower back': new RegExp(`deadlift|good morning|squat|hyperextension|back extension|bent over|sit ?up|\\b(?:superman|row|rows|leg raise|twist|rollout|roll out|pull through|lunge|jump|leg press|toe touch|side bend|side bent|run|knee raise|hip raise|v up|jackknife|reverse hyper|facing dog|inchworm|wheel|front lever|back lever|sphinx|fallout|l sit|back stretch|${OLYMPIC})|spine|erector|lower back`),
  Hip: new RegExp(`${LEGS}|deadlift|good morning|\\b(?:hip|leg raise|knee raise|sit ?up|bridge|thrust|pull through|adduct|abduct|swing|v up|l sit|reverse hyper|leg pull|inchworm|jackknife|hamstring|london)|glute|adductor|abductor|flexor`),
  Knee: new RegExp(`${LEGS}|\\b(?:leg extension|leg curl|knee|sissy|kneeling|wall sit)|quad`),
  Ankle: new RegExp(`${LEGS}|calf|calves|\\b(?:ankle|toe|tiptoe)|soleus|gastroc`),
};

/** The report that rules this exercise out: it hurt here before, or it loads a sore area. */
export function soreReportFor(exercise: Movement, reports: SoreReport[]) {
  const name = plain(exercise.name), text = `${name} ${plain(exercise.muscle ?? '')}`;
  return reports.find(report => plain(report.exercise) === name) ?? reports.find(report => report.area !== 'Somewhere else' && LOADS[report.area].test(text));
}
