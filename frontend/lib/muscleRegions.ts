/** The 3D model's meshes behind each region name the server and the flat drawing use. The first region that lists a mesh paints it. */
export const REGION_MESHES: Record<string, string[]> = {
  chest: ['pec_major_upper', 'pec_major_lower'],
  deltoids: ['anterior_delt', 'lateral_delt', 'posterior_delt'],
  trapezius: ['upper_traps', 'mid_traps', 'lower_traps'],
  'upper-back': ['upper_lats', 'lower_lats', 'teres_major', 'rhomboids', 'rotator_cuff'],
  'lower-back': ['erector_spinae'],
  biceps: ['biceps', 'brachialis'],
  triceps: ['triceps_lateral', 'triceps_long', 'triceps_medial'],
  forearm: ['brachioradialis', 'forearm_extensors', 'forearm_flexors'],
  abs: ['rectus_abdominis', 'transverse_abdominis'],
  obliques: ['obliques', 'serratus_anterior'],
  quadriceps: ['rectus_femoris', 'vastus_group'],
  hamstring: ['lateral_hamstrings', 'medial_hamstrings'],
  gluteal: ['glute_max', 'glute_med'],
  adductors: ['adductors'],
  calves: ['gastrocnemius', 'soleus'],
  tibialis: ['tibialis_anterior', 'fibularis'],
  neck: ['neck_flexors', 'neck_extensors'],
};
export const REGION_NAMES: Record<string, string> = {
  chest: 'Chest', deltoids: 'Shoulders', trapezius: 'Traps', 'upper-back': 'Upper back', 'lower-back': 'Lower back', biceps: 'Biceps', triceps: 'Triceps', forearm: 'Forearms',
  abs: 'Abs', obliques: 'Side abs', quadriceps: 'Quads', hamstring: 'Hamstrings', gluteal: 'Glutes', adductors: 'Inner thighs', calves: 'Calves', tibialis: 'Shins', neck: 'Neck',
};
/** The muscle group each region counts toward, in the server's words (backend/src/analytics/muscles.ts). */
export const REGION_GROUP: Record<string, string> = {
  chest: 'Chest', deltoids: 'Shoulders', triceps: 'Triceps', 'lower-back': 'Back', trapezius: 'Back', 'upper-back': 'Back', biceps: 'Biceps', forearm: 'Forearms',
  quadriceps: 'Quadriceps', hamstring: 'Hamstrings', gluteal: 'Glutes', adductors: 'Adductors', calves: 'Calves', obliques: 'Core', abs: 'Core',
};
/** One green, stronger with more sets: `intensity` runs from 1 to 4. */
export const LOAD_COLORS = ['#b9d6c6', '#7fb39a', '#3d8566', '#0b5d42'];
export const regionColor = (_slug: string, intensity: number) => LOAD_COLORS[intensity - 1] ?? LOAD_COLORS[3];
const BACK = new Set(['trapezius', 'upper-back', 'lower-back', 'triceps', 'hamstring', 'gluteal', 'calves']);
/** The side that shows most of these regions. */
export const bestSide = (slugs: string[]): 'front' | 'back' => slugs.filter(slug => BACK.has(slug)).length > slugs.length / 2 ? 'back' : 'front';
