#!/usr/bin/env node
/**
 * Generate PhysiqueQuest's ExerciseDB v1 tracking classification.
 *
 * Inputs are the real catalog (`ml/data/exercisedb_catalog.json`, 1500 rows) and
 * the runtime pattern definitions in `shared/exerciseEngine.ts`. Rules are
 * deterministic and auditable; nothing here is inferred from the old
 * `exercise_ml_map.json`, whose movement labels were equipment-hint guesses.
 *
 * Outputs:
 *   shared/exerciseTracking.generated.ts
 *   backend/src/pose-tracker/catalog-tracking.generated.ts
 *   output/exercisedb-v1-tracking-coverage.json
 *   docs/pose-tracker/EXERCISEDB_V1_TRACKING_COVERAGE.md
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const catalog = JSON.parse(readFileSync(join(root, 'ml/data/exercisedb_catalog.json'), 'utf8'));
if (!Array.isArray(catalog) || catalog.length !== 1500) {
  throw new Error(`Expected the real 1500-row ExerciseDB v1 catalog, got ${catalog?.length}`);
}

const norm = (value) => String(value ?? '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, ' ').trim();

const PATTERNS = {
  chest_fly: { label: 'Chest fly', joints: 'elbow-shoulder-opposite shoulder', camera: 'front-oblique', count: 'bilateral shoulder horizontal adduction', form: 'none; perspective sensitive' },
  hip_abduction: { label: 'Hip abduction', joints: 'opposite hip-hip-knee', camera: 'front', count: 'bilateral hip abduction', form: 'none; pads may occlude hips' },
  squat: { label: 'Squat', joints: 'hip–knee–ankle', camera: 'side (front for knee tracking)', count: 'bilateral knee flexion/extension', form: 'knee-in screening (front view only)' },
  squat_hold: { label: 'Wall sit', joints: 'hip–knee–ankle', camera: 'side', count: 'isometric hold timer', form: 'none' },
  lunge: { label: 'Lunge / split squat', joints: 'hip–knee–ankle', camera: 'side', count: 'per-side knee flexion/extension', form: 'knee-past-toe screening' },
  hinge: { label: 'Hip hinge', joints: 'shoulder–hip–knee', camera: 'side', count: 'bilateral hip flexion/extension', form: 'spine-line screening' },
  hip_thrust: { label: 'Hip extension', joints: 'shoulder–hip–knee', camera: 'side', count: 'bilateral hip extension', form: 'none' },
  horizontal_push: { label: 'Horizontal push', joints: 'shoulder–elbow–wrist', camera: 'side', count: 'bilateral elbow flexion/extension', form: 'body-line screening' },
  vertical_push: { label: 'Overhead press', joints: 'shoulder–elbow–wrist', camera: 'front', count: 'bilateral elbow extension/flexion', form: 'torso-swing screening' },
  dip: { label: 'Dip', joints: 'shoulder–elbow–wrist', camera: 'side', count: 'bilateral elbow flexion/extension', form: 'none' },
  curl: { label: 'Elbow curl', joints: 'shoulder–elbow–wrist', camera: 'front', count: 'per-side elbow flexion/extension', form: 'torso-swing screening' },
  triceps_extension: { label: 'Elbow extension', joints: 'shoulder–elbow–wrist', camera: 'side', count: 'per-side elbow extension/flexion', form: 'none' },
  horizontal_pull: { label: 'Horizontal pull', joints: 'shoulder–elbow–wrist', camera: 'front', count: 'bilateral elbow flexion/extension', form: 'torso-swing screening' },
  vertical_pull: { label: 'Vertical pull', joints: 'shoulder–elbow–wrist', camera: 'front', count: 'bilateral elbow flexion/extension', form: 'torso-swing screening' },
  lateral_raise: { label: 'Lateral raise', joints: 'hip–shoulder–elbow', camera: 'front', count: 'per-side shoulder abduction', form: 'torso-swing screening' },
  front_raise: { label: 'Front raise', joints: 'hip–shoulder–elbow', camera: 'side', count: 'per-side shoulder flexion', form: 'torso-swing screening' },
  calf_raise: { label: 'Calf raise', joints: 'knee–ankle–foot', camera: 'side', count: 'bilateral plantarflexion', form: 'none' },
  core_flexion: { label: 'Core flexion', joints: 'shoulder–hip–knee', camera: 'side', count: 'bilateral trunk/hip flexion', form: 'none' },
  crunch: { label: 'Crunch', joints: 'shoulder, hip and knee', camera: 'side', count: 'bilateral', form: 'none' },
  leg_curl: { label: 'Leg curl', joints: 'hip, knee and ankle', camera: 'side', count: 'per-side, merged when both move together', form: 'none' },
  leg_extension: { label: 'Leg extension', joints: 'hip, knee and ankle', camera: 'side', count: 'per-side, merged when both move together', form: 'none' },
  hip_extension: { label: 'Hip and back extension', joints: 'shoulder, hip and knee', camera: 'side', count: 'per-side, merged when both move together', form: 'none' },
  reverse_fly: { label: 'Reverse fly', joints: 'both shoulders and a working elbow', camera: 'front', count: 'per-side, merged when both move together', form: 'none' },
  pullover: { label: 'Straight-arm pull', joints: 'hip, shoulder and elbow', camera: 'side', count: 'per-side, merged when both move together', form: 'none' },
  upright_row: { label: 'Upright row', joints: 'shoulders, elbows and wrists', camera: 'front', count: 'per-side, merged when both move together', form: 'none' },
  leg_abduction: { label: 'Leg abduction', joints: 'both hips and the working knee', camera: 'front', count: 'per-side, merged when both move together', form: 'none' },
  hip_adduction: { label: 'Hip adduction', joints: 'both hips and the working knee', camera: 'front', count: 'per-side, merged when both move together', form: 'none' },
  wrist_curl: { label: 'Wrist curl', joints: 'elbow–wrist–index finger', camera: 'side, close', count: 'per-side wrist flexion/extension', form: 'none' },
  shrug: { label: 'Shrug', joints: 'ear–shoulder–opposite shoulder', camera: 'front, close', count: 'bilateral shoulder elevation', form: 'none' },
  whole_body: { label: 'Whole-body movement', joints: 'all visible joints', camera: 'front', count: 'shared rhythm of the visible joints; shown after three reps', form: 'none' },
  timed_hold: { label: 'Timed hold', joints: 'shoulder–hip–knee', camera: 'side', count: 'hold timer', form: 'none' },
  timed_activity: { label: 'Timed activity', joints: 'shoulder–hip–knee', camera: 'side', count: 'active-time timer', form: 'none' },
  core_isometric: { label: 'Core hold', joints: 'shoulder–hip–ankle', camera: 'side', count: 'isometric hold timer', form: 'body-line screening' },
  jumping_jack: { label: 'Jumping jack', joints: 'hip–shoulder–elbow', camera: 'front', count: 'per-side shoulder abduction', form: 'none' },
  mountain_climber: { label: 'Mountain climber', joints: 'hip–knee–ankle', camera: 'side', count: 'per-side knee drive', form: 'none' },
  high_knees: { label: 'High knees', joints: 'hip–knee–ankle', camera: 'side', count: 'per-side knee drive', form: 'none' },
};

// Must match the `mode` field of each spec in shared/exerciseEngine.ts.
const BASE_MODE = {
  chest_fly: 'bilateral', hip_abduction: 'bilateral',
  squat: 'bilateral', squat_hold: 'hold', lunge: 'per_side', hinge: 'bilateral', hip_thrust: 'bilateral',
  horizontal_push: 'bilateral', vertical_push: 'bilateral', dip: 'bilateral', curl: 'per_side',
  triceps_extension: 'per_side', horizontal_pull: 'bilateral', vertical_pull: 'bilateral',
  lateral_raise: 'per_side', front_raise: 'per_side', calf_raise: 'bilateral', core_flexion: 'bilateral',
  crunch: 'bilateral', leg_curl: 'per_side', leg_extension: 'per_side', hip_extension: 'per_side', reverse_fly: 'per_side', pullover: 'per_side', upright_row: 'per_side', leg_abduction: 'per_side', hip_adduction: 'per_side',
  wrist_curl: 'per_side', shrug: 'bilateral', whole_body: 'whole', timed_hold: 'hold', timed_activity: 'hold',
  core_isometric: 'hold', jumping_jack: 'per_side', mountain_climber: 'per_side', high_knees: 'per_side',
};

// Movements where 33 landmarks cannot determine the working movement. Each is
// rejected before any positive rule can claim it.
const UNSUPPORTED_RULES = [
  { test: /\b(wrist|forearm|hand grip|grip strengthener|grip machine|finger|hand curl|wrist roller|wrist extension|wrist flexion)\b/, reason: 'Working motion is wrist/finger movement; the 33 pose landmarks do not include hand or finger joints.' },
  { test: /\b(foam roller|roller|massage|mobility|stretch|flexibility|yoga|pigeon|scorpion|puppy|butterfly|cobra|upward facing dog|downward facing dog|cat cow|thread the needle|world greatest|inchworm)\b/, reason: 'Mobility or stretch drill: no repetition cycle is defined and joint excursion is not a training repetition.' },
  { test: /\b(farmer|farmers|carry|suitcase carry|waiter walk|walk|lunge walk|run|jog|sprint|crawl|bear crawl|high knee run|stepmill|stair|bike|elliptical|ski erg|rowing machine|upper body ergometer|treadmill)\b/, reason: 'Locomotion or ergometer work: counted by distance/time, not by a pose-derived repetition.' },
  { test: /\b(clean|snatch|jerk|thruster|turkish get up|get up|burpee|devil press|complex|circuit|combo|man maker|wall walk|handstand walk)\b/, reason: 'Multi-phase or ballistic lift: one repetition contains several distinct movements and cannot be inferred from a single joint angle.' },
  { test: /\b(bench dip|balance|single leg stand|stand on one leg|wall sit with|plank jack|jump rope|skipping|battle rope|rope wave|sledge|tire flip|sled push|sled drag|box jump|depth jump|broad jump|vertical jump|tuck jump|star jump)\b/, reason: 'Movement depends on equipment contact, jump height or balance state that the landmark angles cannot resolve.' },
  { test: /\b(pullover|straight arm pulldown|pec deck|chest fly|fly|flye|crossover|reverse fly|rear delt fly)\b/, reason: 'Determinant motion is shoulder horizontal adduction/abduction with a near-static elbow; the implemented patterns would measure the wrong joint.' },
  { test: /\b(leg curl|nordic curl|leg extension|hip abduction|hip adduction|glute kickback|kickback machine|back extension machine|hyperextension machine)\b/, reason: 'Machine isolation with the working joint against a pad; landmarks are occluded and the visible angle does not track the load.' },
  { test: /\b(shrug|upright row|neck|chin tuck|scapular|external rotation|internal rotation|rotation|twist|woodchop|chop|lift and chop|halo|around the world)\b/, reason: 'Rotation, scapular or neck motion cannot be measured reliably from 2D pose landmarks.' },
  { test: /\b(superman|hollow hold|hollow rock|reverse hyper|bird dog| dead bug|deadbug|ab wheel|ab roller|rollout|body saw|plank up|plank shoulder|side plank with|plank reach|plank rotation)\b/, reason: 'Hold or floor variation whose working position is not the implemented shoulder–hip–ankle hold line.' },
];

// Families whose working joint is visible even though a broad rejection below names them.
// Checked first; anything twisting, stretching or balancing still falls through to rejection.
const SPECIFIC_RULES = [
  { pattern: 'crunch', test: /\bcrunch(es)?\b/, not: /reverse|bicycle|tuck|raise|touch|side|frog|cross body|roller/ },
  { pattern: 'leg_curl', test: /\bleg curl\b|^assisted prone hamstring$|^glute ham raise$/ },
  { pattern: 'leg_extension', test: /\bleg extension\b/ },
  { pattern: 'hip_extension', test: /\b(hyper ?extension|back extension|reverse hyper|hip extension)\b/, not: /pullover/ },
  { pattern: 'reverse_fly', test: /\b(reverse|rear) fly\b/, not: /plank/ },
  { pattern: 'chest_fly', test: /\b(fly|flyes|crossovers?)\b/, target: /pectorals/ },
  { pattern: 'hip_adduction', test: /\bhip adduction\b/ },
  { pattern: 'hip_abduction', test: /\bband seated hip abduction\b/ },
  { pattern: 'leg_abduction', test: /\bhip abduct(ion|or)\b/, not: /machine|lever|plank|bridge/ },
  { pattern: 'pullover', test: /\b(pullover|straight arm pulldown|pushdown straight arm|rollout|fallout)\b/, not: /front raise|hip extension|press|around/ },
  { pattern: 'upright_row', test: /\bupright row\b/ },
  { pattern: 'vertical_pull', test: /\blat pulldown\b/ },
  { pattern: 'calf_raise', test: /\bcalf raises\b/ },
  { pattern: 'dip', test: /\b(ring dips|bench dips?|three bench dips?|korean dips|elbow dips)\b/ },
  { pattern: 'horizontal_push', test: /\bincline( single arm)? hammer press\b|\bdecline single arm hammer press\b/ },
];
const SPECIFIC_EXCLUSIONS = /stretch|twist|rotation|roller|balance/;

// Exact-name corrections for movements the generic regexes cannot separate.
// Values of null mean "do not claim a pattern"; the exercise is UNSUPPORTED.
const OVERRIDES = new Map(Object.entries({
  'cable squat row with rope attachment': 'horizontal_pull',
  'sled single leg calf press on leg press': 'calf_raise',
  // Plural catalog names miss the singular `dip` movement rule and otherwise
  // fall through to the broader `triceps` extension rule.
  'triceps dips floor': 'dip',
  'weighted triceps dips': 'dip',
  'bridge mountain climber cross body': 'mountain_climber',
  'side bridge': 'core_isometric',
  'isometric wipers': 'whole_body',
  'isometric chest squeeze': 'timed_hold',
  'hanging straight leg hip raise': 'core_flexion',
  'hanging leg hip raise': 'core_flexion',
  'lying leg hip raise': 'core_flexion',
  'incline leg hip raise leg straight': 'core_flexion',
  'hanging straight twisting leg hip raise': 'core_flexion',
  'weighted hanging leg hip raise': 'core_flexion',
  'dumbbell step up lunge': 'lunge',
  'lower back curl': 'whole_body',
  'london bridge': 'whole_body',
  'exercise ball dip': 'dip',
  'swing 360': 'whole_body',
  'weighted kneeling step with swing': 'whole_body',
  'split squats': 'lunge',
  'half knee bends': 'squat',
  'sled 45 leg wide press': 'squat',
  'barbell rack pull': 'hinge',
  'band hip lift': 'hip_thrust',
  'band hip thrusts on knees': 'hip_thrust',
  'ez bar seated curls': 'curl',
  'dumbbell hammer curls with arm blaster': 'curl',
  'cable forward raise': 'front_raise',
  'cable front shoulder raise': 'front_raise',
  'standing calves': 'calf_raise',
  'leg pull in flat bench': 'core_flexion',
  'pull in on stability ball': 'core_flexion',
  'hug knees to chest': 'core_flexion',
  'cocoons': 'core_flexion',
  'star jump': 'jumping_jack',
  'smith hip raise': 'hip_thrust',
  'hip raise bent knee': 'hip_thrust',
  'glute bridge march': 'hip_thrust',
  'pelvic tilt into bridge': 'hip_thrust',
  'rear decline bridge': 'hip_thrust',
  'single leg bridge with outstretched leg': 'hip_thrust',
}));

const POSITIVE_RULES = [
  { pattern: 'squat_hold', test: /\b(wall sit|wall squat hold)\b/ },
  { pattern: 'lunge', test: /\b(lunge|reverse lunge|walking lunge|curtsy lunge|curtsey lunge|side lunge|deficit lunge|split squat|step up)\b/ },
  { pattern: 'squat', test: /\b(squat|hack squat|leg press|sissy squat|juarez valley squat|zercher squat|front squat|overhead squat|goblet squat|sumo squat|jump squat|pistol squat)\b/ },
  { pattern: 'calf_raise', test: /\b(calf press|calf raise|calf raise hold)\b/ },
  { pattern: 'hinge', test: /\b(deadlift|romanian|rdl|stiff leg|good morning|hip hinge|swing|pull through|hip extension|back extension|reverse hyper)\b/ },
  { pattern: 'hip_thrust', test: /\b(hip thrust|glute bridge|frog pump|hip raise|single leg bridge|bridge)\b/ },
  { pattern: 'dip', test: /\b(dip|triceps dip|chest dip)\b/ },
  { pattern: 'horizontal_push', test: /\b(push up|pushup|bench press|chest press|floor press|press up|incline press|decline press|close grip press|board press)\b/ },
  { pattern: 'vertical_push', test: /\b(shoulder press|overhead press|military press|arnold press|push press|landmine press|z press|seated press|dumbbell press)\b/ },
  { pattern: 'curl', test: /\bcurl\b/ },
  { pattern: 'triceps_extension', test: /\b(triceps|skull crusher|french press|pushdown|push down|overhead extension|kickback|jm press|tate press)\b/ },
  { pattern: 'horizontal_pull', test: /\b(row|face pull|high pull|pull apart|band pull)\b/ },
  { pattern: 'vertical_pull', test: /\b(pulldown|pull down|pull ?ups?|pullups?|chin ?ups?|chinups?|lat pull)\b/ },
  { pattern: 'lateral_raise', test: /\b(lateral raise|side raise|scaption|rear delt raise|rear lateral raise)\b/ },
  { pattern: 'front_raise', test: /\b(front raise|raise front)\b/ },
  { pattern: 'calf_raise', test: /\b(calf raise|calf press|heel raise|donkey calf)\b/ },
  { pattern: 'jumping_jack', test: /\b(jumping jack|jack jump|star jack)\b/ },
  { pattern: 'mountain_climber', test: /\b(mountain climber|climber)\b/ },
  { pattern: 'high_knees', test: /\b(high knee|high knees)\b/ },
  { pattern: 'core_flexion', test: /\b(crunch|sit up|leg raise|knee raise|leg lift|knee lift|v up|jackknife|toes to bar|bicycle|dead bug|deadbug|toe tap|heel tap|reverse crunch|lying leg|hanging knee|hanging leg|captain chair)\b/ },
  { pattern: 'core_isometric', test: /\b(plank|hollow body hold|iso hold|isometric)\b/ },
];

// Secondary evidence from the catalog's own target muscles. Only used for names
// whose movement noun is unambiguous; rejections above always win.
const MUSCLE_FALLBACKS = [
  { pattern: 'vertical_push', noun: /\bpress\b/, target: /deltoids|shoulders/ },
  { pattern: 'horizontal_push', noun: /\bpress\b/, target: /pectorals|chest/ },
  { pattern: 'horizontal_pull', noun: /\brow\b/, target: /latissimus|upper back|back/ },
  { pattern: 'vertical_pull', noun: /\bpull\b/, target: /latissimus|upper back|back/ },
  { pattern: 'curl', noun: /\bcurl\b/, target: /biceps/ },
  { pattern: 'triceps_extension', noun: /\bextension\b/, target: /triceps/ },
  { pattern: 'core_flexion', noun: /\b(crunch|sit up|leg raise)\b/, target: /abdominals/ },
];

// Everything the joint-angle rules above leave out, first match wins. Nothing in the library is left without a tracker.
const REMAINING_RULES = [
  { pattern: 'whole_body', test: /dynamic|rocking|toe touch|run release|push to run|inchworm|pose sequence|front lever reps|step to overhead/ },
  { pattern: 'lunge', test: /lunge/ },
  { pattern: 'wrist_curl', test: /wrist (curl|roller|circles)|finger curls|hand squeeze|gripper hands|pronation|supination|single arm rotate/ },
  { pattern: 'calf_raise', test: /ankle circles|toe raise|rotary calf/ },
  { pattern: 'shrug', test: /shrug|^scapula/ },
  { pattern: 'timed_activity', test: /\b(run|walk|walking|bike|elliptical|cross trainer|sprints|ergometer|bear crawl|carry|jump rope|battling ropes|ski step|quick feet|rope climb|back and forth step)\b/ },
  { pattern: 'timed_hold', test: /stretch|\bpose\b|planche|\blever\b|maltese|^flag$|sphinx|upward facing dog|\b[lv] sit\b|^handstand$|balance board|ball hug|standing archer|roller (back|hip|side)/ },
  { pattern: 'curl', test: /biceps curl|leg concentration curl/ },
  { pattern: 'dip', test: /\bdips\b|body up/ },
  { pattern: 'triceps_extension', test: /triceps extension|skull ?crusher|skull press|kickbacks|elbow press|cable rear drive|face press/ },
  { pattern: 'vertical_push', test: /neck press|kettlebell bent press/ },
  { pattern: 'horizontal_push', test: /pin presses|reverse grip press|hammer press|pallof press|chest (pass|push|throw)|push up/ },
  { pattern: 'vertical_pull', test: /muscle up|\bchin\b|pulldown/ },
  { pattern: 'horizontal_pull', test: /crossover seated row|twist row/ },
  { pattern: 'reverse_fly', test: /reverse fly|deltoid rear|rear fly/ },
  { pattern: 'chest_fly', test: /twist(ed)? fly/ },
  { pattern: 'lateral_raise', test: /iron cross|\b[ty] raise|one hand raise/ },
  { pattern: 'front_raise', test: /shoulder raises?$|dumbbell (raise|incline raise)$|alternate raise/ },
  { pattern: 'squat', test: /front squat|cossack/ },
  { pattern: 'hip_thrust', test: /^pelvic tilt|lying lifting on hip/ },
  { pattern: 'pullover', test: /pullover/ },
  { pattern: 'whole_body', test: /./ },
];

const MACHINE_EQUIPMENT = /machine|smith|sled|cable|assisted|stability ball|bosu|suspension|medicine ball|ab wheel|rope|towel|hammer|tire|weighted/;
// Only equipment that physically sits between the camera and the measured joints.
const OCCLUDING_EQUIPMENT = /machine|smith|sled|assisted|leg press|hack squat|ab wheel|stability ball|bosu/;
const FLOOR_OR_BENCH_POSITION = /\b(lying|prone|supine|reclined|floor|on floor|floor press|bench press|incline bench|decline bench|bench dip)\b/;
const LOADED_EQUIPMENT = /barbell|dumbbell|kettlebell|ez bar|trap bar|olympic barbell|resistance band|weighted/;
const LYING_POSITION = /\b(lying|prone|supine|seated|kneeling|reclined|incline bench|decline bench|bench)\b/;
const SIDE_ATTRIBUTION = /\b(single arm|single leg|one arm|one leg|alternating|alternate|side)\b/;
const FAST_MOTION = /\b(jump|jumping|plyo|push press|high knee|mountain climber|jack)\b/;
const UNILATERAL_METADATA = /\b(single|one)\s+(arm|leg|side)\b|\b(alternating|alternate|unilateral)\b|\b(left|right)\s+(arm|leg)\b/;

// Families that can be done with one limb or both. Both together is one repetition, even when one side runs a little late or is half hidden.
const EITHER_SIDE = new Set(['curl', 'triceps_extension', 'lateral_raise', 'front_raise', 'reverse_fly', 'pullover', 'upright_row', 'leg_curl', 'leg_extension']);
const ONE_SIDED_BY_NATURE = /\b(concentration|side lying|archer|single|one arm|one leg|one hand|alternat\w*)\b/;

const DATASET_PATTERNS = new Set(['squat', 'hinge', 'curl', 'triceps_extension', 'horizontal_push', 'core_flexion', 'core_isometric', 'lateral_raise']);

const byId = new Map();
const patternMembers = new Map();
const counts = { FULLY_SUPPORTED: 0, PARTIALLY_SUPPORTED: 0, NOT_YET_VALIDATED: 0, UNSUPPORTED: 0 };
const patternCounts = {};

for (const exercise of catalog) {
  const id = String(exercise.exerciseId ?? '');
  const name = String(exercise.name ?? '');
  const normalized = norm(name);
  const equipment = (exercise.equipments ?? []).map(norm);
  const bodyParts = (exercise.bodyParts ?? []).map(norm);
  const instructions = (exercise.instructions ?? []).map(norm).join(' ');

  const blocked = UNSUPPORTED_RULES.find((rule) => rule.test.test(normalized));
  const targets = (exercise.targetMuscles ?? []).map(norm).join(' ');
  const specific = SPECIFIC_EXCLUSIONS.test(normalized) ? undefined
    : SPECIFIC_RULES.find((rule) => rule.test.test(normalized) && !rule.not?.test(normalized) && (!rule.target || rule.target.test(targets)));
  let pattern = null;
  let gapReason = null;

  if (/^(machine|lever|sled|cable|dumbbell).*\b(chest fly|seated fly|pec deck|butterfly)\b/.test(normalized) && !/reverse|rear/.test(normalized)) {
    pattern = 'chest_fly';
  } else if (/\b(machine|lever)\b.*\bhip abduction\b/.test(normalized)) {
    pattern = 'hip_abduction';
  } else if (OVERRIDES.has(normalized)) {
    pattern = OVERRIDES.get(normalized);
  } else if (specific) {
    pattern = specific.pattern;
  } else if (!blocked) {
    const positive = POSITIVE_RULES.find((rule) => rule.test.test(normalized));
    if (positive) {
      pattern = positive.pattern;
      // Correct a few names the generic rules would otherwise capture.
      if (pattern === 'curl' && /leg|nordic|wrist|finger|neck|toe/.test(normalized)) pattern = null;
    } else {
      const target = (exercise.targetMuscles ?? []).map(norm).join(' ');
      const fallback = MUSCLE_FALLBACKS.find((rule) => rule.noun.test(normalized) && rule.target.test(target));
      if (fallback) pattern = fallback.pattern;
    }
  }

  pattern ??= REMAINING_RULES.find((rule) => rule.test.test(normalized)).pattern;

  // Per-exercise overrides come only from catalog metadata that names a concrete
  // movement property. Empty override means the family configuration is used as-is.
  const override = {};
  const overrideBasis = [];
  if (pattern) {
    const baseMode = BASE_MODE[pattern];
    if (baseMode && baseMode !== 'hold' && baseMode !== 'whole' && baseMode !== 'per_side' && UNILATERAL_METADATA.test(`${normalized} ${instructions}`)) {
      override.mode = 'per_side';
      overrideBasis.push('name/instructions describe a unilateral or alternating movement');
    } else if (EITHER_SIDE.has(pattern) && !UNILATERAL_METADATA.test(`${normalized} ${instructions}`) && !ONE_SIDED_BY_NATURE.test(normalized)) {
      override.mode = 'bilateral';
      overrideBasis.push('both limbs move together, so the two sides are one repetition');
    }
    const occluded = equipment.some((value) => OCCLUDING_EQUIPMENT.test(value));
    if (FLOOR_OR_BENCH_POSITION.test(normalized) || occluded) {
      override.visibility = 0.45;
      overrideBasis.push(occluded ? 'machine or bench equipment can occlude the measured joints' : 'floor or bench position can hide the far-side landmarks');
    }
    if (FAST_MOTION.test(normalized)) {
      override.minRepMs = 250;
      override.maxRepMs = 6000;
      override.dwellMs = 50;
      overrideBasis.push('name describes a fast or ballistic movement');
    }
    if (pattern === 'vertical_push' && (/^machine shoulder press$/.test(normalized) || normalized === 'barbell standing bradford press')) {
      override.view = 'side';
      overrideBasis.push('side view keeps the pressing elbow hinge visible through the shoulder press path');
    }
  }

  const gaps = [];
  if (pattern) {
    if (equipment.some((value) => MACHINE_EQUIPMENT.test(value))) gaps.push('equipment can occlude the measured joints');
    if (equipment.some((value) => LOADED_EQUIPMENT.test(value))) gaps.push('external load is not observed; only the body segment angle is measured');
    if (LYING_POSITION.test(normalized)) gaps.push('floor/bench position hides the far-side landmarks');
    if (SIDE_ATTRIBUTION.test(normalized) || override.mode !== 'bilateral' && ['lunge', 'curl', 'triceps_extension', 'lateral_raise', 'front_raise', 'jumping_jack', 'mountain_climber', 'high_knees', 'leg_curl', 'leg_extension', 'hip_extension', 'reverse_fly', 'pullover', 'upright_row', 'leg_abduction', 'hip_adduction'].includes(pattern)) {
      gaps.push('per-side counting attributes a repetition to the more visible side');
    }
    if (FAST_MOTION.test(normalized)) gaps.push('fast movement may fall between sampled frames');
    if (pattern === 'whole_body') gaps.push('counts the rhythm of the whole movement; it cannot tell which exercise is being done');
    if (pattern === 'wrist_curl') gaps.push('hand joints are small and often hidden behind the weight');
    if (pattern === 'timed_hold' || pattern === 'timed_activity') gaps.push('time in view is measured, not technique');
    if (pattern === 'core_isometric' || pattern === 'squat_hold') gaps.push('hold quality is inferred from joint stability only');
    if (pattern === 'core_flexion' && /twist|bicycle|rotation/.test(normalized)) gaps.push('rotation is not measured; only flexion is counted');
    if (pattern === 'squat' && /leg press|hack squat|smith/.test(normalized)) gaps.push('machine path constrains the movement; the free-weight squat model may not match');
  }

  let support;
  let reason;
  if (gaps.length) {
    support = 'PARTIALLY_SUPPORTED';
    reason = `Implemented ${PATTERNS[pattern].label} pattern with known limitation: ${gaps[0]}.`;
  } else {
    support = 'NOT_YET_VALIDATED';
    reason = `Implemented ${PATTERNS[pattern].label} pattern; no real-person validation for this exercise.`;
  }
  counts[support] += 1;
  if (pattern) {
    patternCounts[pattern] = (patternCounts[pattern] ?? 0) + 1;
    if (!patternMembers.has(pattern)) patternMembers.set(pattern, []);
    patternMembers.get(pattern).push(name);
    gapReason = gaps.length ? gaps : null;
  }

  byId.set(id, {
    id, name, pattern, support, reason, gaps: gapReason, camera: pattern ? PATTERNS[pattern].camera : null,
    override: Object.keys(override).length ? override : null, overrideBasis,
  });
}

const ids = [...byId.keys()];
if (ids.length !== 1500) throw new Error(`Expected 1500 unique IDs, got ${ids.length}`);

const generatedAt = new Date().toISOString();
const header = `// GENERATED by scripts/generate-exercise-coverage.mjs from ml/data/exercisedb_catalog.json.\n// Do not edit by hand. Regenerate with: node scripts/generate-exercise-coverage.mjs\n// ${generatedAt}\n`;

const compact = Object.fromEntries([...byId.values()].map((row) => {
  const entry = { pattern: row.pattern, support: row.support };
  if (row.override) entry.override = row.override;
  return [row.id, entry];
}));
const overrideCount = [...byId.values()].filter((row) => row.override).length;
const modeOverrideCount = [...byId.values()].filter((row) => row.override?.mode).length;
const ts = `${header}\nexport type CatalogSupport = 'FULLY_SUPPORTED' | 'PARTIALLY_SUPPORTED' | 'NOT_YET_VALIDATED' | 'UNSUPPORTED';\nexport type CatalogTrackingRecord = { pattern: string | null; support: CatalogSupport; override?: Record<string, unknown> };\nexport const catalogTrackingMap: Record<string, CatalogTrackingRecord> = ${JSON.stringify(compact)};\n`;
writeFileSync(join(root, 'shared/exerciseTracking.generated.ts'), ts);
writeFileSync(join(root, 'backend/src/pose-tracker/catalog-tracking.generated.ts'), `${header}\nexport type CatalogTrackingRecord = { pattern: string | null; support: 'FULLY_SUPPORTED' | 'PARTIALLY_SUPPORTED' | 'NOT_YET_VALIDATED' | 'UNSUPPORTED'; override?: Record<string, unknown> };\nexport const catalogTrackingMap: Record<string, CatalogTrackingRecord> = ${JSON.stringify(compact)};\n`);

writeFileSync(join(root, 'output/exercisedb-v1-tracking-coverage.json'), JSON.stringify({
  generatedAt, catalogSize: catalog.length, uniqueIds: ids.length, counts, patternCounts, overrideCount, modeOverrideCount,
  records: [...byId.values()],
}, null, 2));

const cell = (value) => String(value).replace(/\|/g, '\\|');
const rows = [...byId.values()].map((row) => {
  const spec = row.pattern ? PATTERNS[row.pattern] : null;
  const hasData = row.pattern ? DATASET_PATTERNS.has(row.pattern) : false;
  const model = 'No exercise-specific model. pattern_v1 movement classifier is unvalidated per exercise.';
  const validation = row.support === 'UNSUPPORTED' ? 'Not applicable — no configuration' : 'No real-person clips for this exercise; device validation pending';
  const blockers = row.support === 'UNSUPPORTED' ? row.reason : (row.gaps?.join('; ') ?? 'Only validation is missing; no known implementation gap');
  const override = row.override ? [
    row.override.mode ? `mode ${row.override.mode}` : '',
    row.override.visibility !== undefined ? `visibility ${row.override.visibility}` : '',
    row.override.view ? `camera view ${row.override.view}` : '',
    row.override.minRepMs !== undefined ? `min rep ${row.override.minRepMs} ms` : '',
    row.override.maxRepMs !== undefined ? `max rep ${row.override.maxRepMs} ms` : '',
    row.override.dwellMs !== undefined ? `dwell ${row.override.dwellMs} ms` : '',
  ].filter(Boolean).join('; ') : 'Family defaults';
  return `| ${cell(row.id)} | ${cell(row.name)} | ${spec?.label ?? 'None'} | ${spec?.joints ?? '—'} | ${spec?.camera ?? '—'} | ${row.pattern ? `${row.pattern} · ${spec.count}` : 'Manual logging only'} | ${cell(override)} | ${spec ? 'Joint-angle state machine' : '—'} | ${spec ? 'start → working → peak → returning' : '—'} | ${spec ? 'Smoothed joint angle, min/max excursion' : '—'} | ${spec?.form ?? '—'} | ${hasData ? 'PushUpBench (CC-BY-4.0) movement family' : 'No licensed training clips for this movement'} | ${model} | **${row.support.replaceAll('_', ' ')}** | ${validation} | ${row.overrideBasis?.length ? cell(row.overrideBasis.join('; ')) + '. ' : ''}${blockers} |`;
}).join('\n');

const summaryByPattern = Object.entries(patternCounts).sort((a, b) => b[1] - a[1]).map(([pattern, count]) => {
  const specs = PATTERNS[pattern];
  return `| ${specs.label} | \`${pattern}\` | ${count} | ${specs.camera} | ${specs.count} | ${specs.form} |`;
}).join('\n');

const md = `# ExerciseDB v1 — PoseTracker Tracking Coverage

Generated ${generatedAt} from the repository's actual ExerciseDB v1 catalog
(\`ml/data/exercisedb_catalog.json\`, ${catalog.length} rows) and the runtime patterns in
\`shared/exerciseEngine.ts\`. Regenerate with \`node scripts/generate-exercise-coverage.mjs\`.

## Classification rubric

An exercise is **not** supported because it has a registry row or a name match. Support requires an
implemented, exercise-appropriate analysis configuration. Validation is reported separately, because
implementation completeness and measured accuracy are different claims.

| Classification | Meaning |
|---|---|
| **FULLY SUPPORTED** | Configuration implemented **and** validated on real recordings of that exercise (subject-disjoint rep-count accuracy reported). Currently **0** exercises meet this. |
| **PARTIALLY SUPPORTED** | Configuration implemented, but a known capability gap remains (equipment occlusion, external load not observed, floor position, side attribution, fast sampling, hold inference). Accuracy is unvalidated. |
| **NOT YET VALIDATED** | Configuration implemented with no known capability gap, but no real-person validation exists for the exercise. Accuracy is unvalidated. |
| **UNSUPPORTED** | The determinant movement cannot be derived reliably from the 33 MediaPipe landmarks, or no deterministic configuration exists. Manual logging remains available. |

### What "validated" would require

The repository has real rep-count evidence for **two** PushUpBench clips
(\`ml/reports/t4_rep_counter/pushupbench_exercise_rep_results.json\`): 0 exact matches, 0 within ±1.
That is not enough to validate any exercise, which is why no row, and no pattern family, is marked
FULLY SUPPORTED. The pattern classifier (\`ml/models/pattern_v1\`) reports test macro-F1 0.36–0.47 and
is also not per-exercise evidence.

## Summary

| Classification | Exercises |
|---|---:|
| FULLY SUPPORTED | ${counts.FULLY_SUPPORTED} |
| PARTIALLY SUPPORTED | ${counts.PARTIALLY_SUPPORTED} |
| NOT YET VALIDATED | ${counts.NOT_YET_VALIDATED} |
| UNSUPPORTED | ${counts.UNSUPPORTED} |
| **Total** | **${catalog.length}** |

Per-exercise overrides generated: **${overrideCount}** (${modeOverrideCount} switch to per-side counting).
The remaining ${catalog.length - overrideCount} use the family defaults unchanged.

## Base configurations and per-exercise overrides

Each exercise has its own generated record. The family spec supplies the measured joint triplet,
camera, phase logic and default thresholds. The record may then carry per-exercise overrides derived
from that exercise's catalog metadata: unilateral/alternating names switch to per-side counting,
floor/bench/machine entries lower the visibility floor, and fast or paused movements adjust the
minimum rep time and peak dwell. Overrides never change the measured joints, never create a pattern,
and are not validation evidence. Exercises without a metadata signal use the family defaults and are
marked "Family defaults" in the matrix.

| Pattern | ID | Exercises | Camera | Repetition logic | Form screening |
|---|---|---:|---|---|---|
${summaryByPattern}

## Full matrix

Columns: catalog ID · exact catalog name · movement pattern · measured landmarks · required camera ·
tracking configuration · repetition implementation · phase detection · range of motion · form
assessment · dataset/training data · model support · classification · validation · blockers.

| ID | Exercise | Pattern | Landmarks | Camera | Configuration | Per-exercise override | Rep counting | Phases | ROM | Form | Dataset | Model | Classification | Validation | Blockers |
|---|---|---|---|---|---|---|---|---|---|---:|---|---|---|
${rows}

## Honest limitations

- No exercise has real-device or real-person validation. The native paths are implemented but must be
  treated as experimental until \`POSETRACKER_DEVICE_VALIDATION.md\` records actual device runs.
- Form rules are landmark screening heuristics, not technique or safety assessments.
- External load, machine resistance, band tension and exercise identity are not observed by pose
  landmarks; only body-segment geometry is.
- Uploaded-video and live paths share the same engine and thresholds, but sampling rates differ
  (live ≈15 fps, video 10 fps). The parity test checks identical landmark sequences at both rates;
  it does not replace device testing on recorded video.
`;
writeFileSync(join(root, 'docs', 'pose-tracker', 'EXERCISEDB_V1_TRACKING_COVERAGE.md'), md);

console.log('catalog', catalog.length, 'unique', ids.length);
console.log(counts);
console.log(patternCounts);
