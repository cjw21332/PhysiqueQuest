import type { PatternId, PatternSpec } from './exerciseEngine';

export const LM = {
  nose: 0,
  leftEar: 7,
  rightEar: 8,
  leftShoulder: 11,
  rightShoulder: 12,
  leftElbow: 13,
  rightElbow: 14,
  leftWrist: 15,
  rightWrist: 16,
  leftHip: 23,
  rightHip: 24,
  leftKnee: 25,
  rightKnee: 26,
  leftAnkle: 27,
  rightAnkle: 28,
  leftIndex: 19,
  rightIndex: 20,
  leftHeel: 29,
  rightHeel: 30,
  leftFootIndex: 31,
  rightFootIndex: 32,
} as const;


export const SPECS: Record<PatternId, PatternSpec> = {
  chest_fly: {
    id: 'chest_fly', label: 'Chest fly', camera: 'front',
    joints: { left: [LM.leftElbow, LM.leftShoulder, LM.rightShoulder], right: [LM.rightElbow, LM.rightShoulder, LM.leftShoulder] },
    startAngle: 170, peakAngle: 70, peakThreshold: .8,
    minRom: 35, minRepMs: 400, maxRepMs: 9000, dwellMs: 0, visibility: .55, mode: 'bilateral', form: [],
    cue: { start: 'Show both shoulders and a working elbow from a front-oblique view.', working: 'Bring the upper arms together.', peak: 'Return under control.', lost: 'Keep both shoulders and a working elbow visible.' },
  },
  hip_abduction: {
    id: 'hip_abduction', label: 'Hip abduction', camera: 'front',
    joints: { left: [LM.rightHip, LM.leftHip, LM.leftKnee], right: [LM.leftHip, LM.rightHip, LM.rightKnee] },
    startAngle: 90, peakAngle: 135, peakThreshold: .8,
    minRom: 20, minRepMs: 400, maxRepMs: 9000, dwellMs: 0, visibility: .55, mode: 'bilateral', form: [],
    cue: { start: 'Show both hips and a knee from the front.', working: 'Move the knees apart.', peak: 'Return under control.', lost: 'Keep both hips and a knee visible above the pads.' },
  },
  squat: {
    id: 'squat', label: 'Squat', camera: 'side',
    joints: { left: [LM.leftHip, LM.leftKnee, LM.leftAnkle], right: [LM.rightHip, LM.rightKnee, LM.rightAnkle] },
    startAngle: 172, peakAngle: 95, peakThreshold: 0.85,
    minRom: 55, minRepMs: 500, maxRepMs: 8000, dwellMs: 0, visibility: 0.6, mode: 'bilateral',
    form: ['knee_valgus'], cue: {
      start: 'Stand tall with hips, knees and ankles in view.',
      working: 'Lower under control.',
      peak: 'Reach a comfortable depth, then stand.',
      lost: 'Move so hip, knee and ankle stay visible.',
    },
  },
  squat_hold: {
    id: 'squat_hold', label: 'Wall sit', camera: 'side',
    joints: { left: [LM.leftHip, LM.leftKnee, LM.leftAnkle], right: [LM.rightHip, LM.rightKnee, LM.rightAnkle] },
    startAngle: 172, peakAngle: 95, peakThreshold: 0.8,
    minRom: 40, minRepMs: 500, maxRepMs: 8000, dwellMs: 80, visibility: 0.6, mode: 'hold',
    hold: { minAngle: 80, maxAngle: 115, minHoldMs: 5000, maxDriftDeg: 12 },
    form: [], cue: {
      start: 'Set up side-on with hip, knee and ankle visible.',
      working: 'Hold the seated position.',
      peak: 'Hold steady; the timer runs while the angle stays in range.',
      lost: 'Move so hip, knee and ankle stay visible.',
    },
  },
  lunge: {
    id: 'lunge', label: 'Lunge', camera: 'side',
    joints: { left: [LM.leftHip, LM.leftKnee, LM.leftAnkle], right: [LM.rightHip, LM.rightKnee, LM.rightAnkle] },
    startAngle: 172, peakAngle: 95, peakThreshold: 0.82,
    minRom: 50, minRepMs: 500, maxRepMs: 9000, dwellMs: 80, visibility: 0.6, mode: 'per_side',
    form: ['knee_over_toe'], cue: {
      start: 'Stand side-on with both legs visible.',
      working: 'Step and lower under control.',
      peak: 'Front knee bent, torso tall.',
      lost: 'Move so both hip, knee and ankle lines stay visible.',
    },
  },
  hinge: {
    id: 'hinge', label: 'Hip hinge', camera: 'side',
    joints: { left: [LM.leftShoulder, LM.leftHip, LM.leftKnee], right: [LM.rightShoulder, LM.rightHip, LM.rightKnee] },
    startAngle: 172, peakAngle: 95, peakThreshold: 0.85,
    minRom: 40, minRepMs: 600, maxRepMs: 10000, dwellMs: 80, visibility: 0.6, mode: 'bilateral',
    form: ['spine_neutral'], cue: {
      start: 'Stand side-on, shoulders and hips visible.',
      working: 'Push the hips back; keep the spine long.',
      peak: 'Feel the hamstrings, then stand.',
      lost: 'Move so shoulder, hip and knee stay visible.',
    },
  },
  hip_thrust: {
    id: 'hip_thrust', label: 'Hip extension', camera: 'side',
    joints: { left: [LM.leftShoulder, LM.leftHip, LM.leftKnee], right: [LM.rightShoulder, LM.rightHip, LM.rightKnee] },
    startAngle: 100, peakAngle: 165, peakThreshold: 0.82,
    minRom: 35, minRepMs: 500, maxRepMs: 9000, dwellMs: 80, visibility: 0.6, mode: 'bilateral',
    form: [], cue: {
      start: 'Lie or sit side-on with shoulder, hip and knee visible.',
      working: 'Drive the hips up.',
      peak: 'Squeeze at the top without arching the lower back.',
      lost: 'Move so shoulder, hip and knee stay visible.',
    },
  },
  horizontal_push: {
    id: 'horizontal_push', label: 'Horizontal push', camera: 'side',
    joints: { left: [LM.leftShoulder, LM.leftElbow, LM.leftWrist], right: [LM.rightShoulder, LM.rightElbow, LM.rightWrist] },
    startAngle: 170, peakAngle: 85, peakThreshold: 0.85,
    minRom: 45, minRepMs: 400, maxRepMs: 8000, dwellMs: 60, visibility: 0.55, mode: 'bilateral',
    form: ['body_line'], cue: {
      start: 'Set up side-on with shoulder, elbow and wrist visible.',
      working: 'Lower with the body in one line.',
      peak: 'Chest near the bottom, then press.',
      lost: 'Move so shoulder, elbow and wrist stay visible.',
    },
  },
  vertical_push: {
    id: 'vertical_push', label: 'Overhead press', camera: 'front',
    joints: { left: [LM.leftShoulder, LM.leftElbow, LM.leftWrist], right: [LM.rightShoulder, LM.rightElbow, LM.rightWrist] },
    startAngle: 70, peakAngle: 165, peakThreshold: 0.85,
    minRom: 45, minRepMs: 500, maxRepMs: 8000, dwellMs: 80, visibility: 0.55, mode: 'bilateral',
    form: ['torso_swing'], cue: {
      start: 'Face the camera with shoulders, elbows and wrists visible.',
      working: 'Press overhead without leaning back.',
      peak: 'Arms long, ribs down, then lower.',
      lost: 'Move so shoulder, elbow and wrist stay visible.',
    },
  },
  dip: {
    id: 'dip', label: 'Dip', camera: 'side',
    joints: { left: [LM.leftShoulder, LM.leftElbow, LM.leftWrist], right: [LM.rightShoulder, LM.rightElbow, LM.rightWrist] },
    startAngle: 172, peakAngle: 85, peakThreshold: 0.85,
    minRom: 45, minRepMs: 500, maxRepMs: 9000, dwellMs: 80, visibility: 0.55, mode: 'bilateral',
    form: [], cue: {
      start: 'Set up side-on with shoulders, elbows and wrists visible.',
      working: 'Lower under control.',
      peak: 'Reach a comfortable depth, then press.',
      lost: 'Move so shoulder, elbow and wrist stay visible.',
    },
  },
  curl: {
    id: 'curl', label: 'Elbow curl', camera: 'front',
    joints: { left: [LM.leftShoulder, LM.leftElbow, LM.leftWrist], right: [LM.rightShoulder, LM.rightElbow, LM.rightWrist] },
    startAngle: 165, peakAngle: 45, peakThreshold: 0.85,
    minRom: 45, minRepMs: 400, maxRepMs: 8000, dwellMs: 80, visibility: 0.55, mode: 'per_side',
    form: ['torso_swing'], cue: {
      start: 'Face the camera with shoulders, elbows and wrists visible.',
      working: 'Curl without swinging the torso.',
      peak: 'Squeeze, then lower under control.',
      lost: 'Move so shoulder, elbow and wrist stay visible.',
    },
  },
  triceps_extension: {
    id: 'triceps_extension', label: 'Elbow extension', camera: 'side',
    joints: { left: [LM.leftShoulder, LM.leftElbow, LM.leftWrist], right: [LM.rightShoulder, LM.rightElbow, LM.rightWrist] },
    startAngle: 50, peakAngle: 165, peakThreshold: 0.85,
    minRom: 45, minRepMs: 400, maxRepMs: 8000, dwellMs: 80, visibility: 0.55, mode: 'per_side',
    form: [], cue: {
      start: 'Set up so shoulder, elbow and wrist are visible.',
      working: 'Extend the elbow without moving the upper arm.',
      peak: 'Finish long, then return under control.',
      lost: 'Move so shoulder, elbow and wrist stay visible.',
    },
  },
  horizontal_pull: {
    id: 'horizontal_pull', label: 'Horizontal pull', camera: 'front',
    joints: { left: [LM.leftShoulder, LM.leftElbow, LM.leftWrist], right: [LM.rightShoulder, LM.rightElbow, LM.rightWrist] },
    startAngle: 165, peakAngle: 55, peakThreshold: 0.82,
    minRom: 40, minRepMs: 500, maxRepMs: 9000, dwellMs: 80, visibility: 0.55, mode: 'bilateral',
    form: ['torso_swing'], cue: {
      start: 'Face the camera with shoulders, elbows and wrists visible.',
      working: 'Pull without leaning back.',
      peak: 'Squeeze the shoulder blades, then release.',
      lost: 'Move so shoulder, elbow and wrist stay visible.',
    },
  },
  vertical_pull: {
    id: 'vertical_pull', label: 'Vertical pull', camera: 'front',
    joints: { left: [LM.leftShoulder, LM.leftElbow, LM.leftWrist], right: [LM.rightShoulder, LM.rightElbow, LM.rightWrist] },
    startAngle: 170, peakAngle: 40, peakThreshold: 0.82,
    minRom: 45, minRepMs: 500, maxRepMs: 9000, dwellMs: 80, visibility: 0.55, mode: 'bilateral',
    form: ['torso_swing'], cue: {
      start: 'Keep hands and elbows in view, body still.',
      working: 'Pull with the elbows, not the torso.',
      peak: 'Full contraction, then lower under control.',
      lost: 'Move so shoulder, elbow and wrist stay visible.',
    },
  },
  lateral_raise: {
    id: 'lateral_raise', label: 'Lateral raise', camera: 'front',
    joints: { left: [LM.leftHip, LM.leftShoulder, LM.leftElbow], right: [LM.rightHip, LM.rightShoulder, LM.rightElbow] },
    startAngle: 12, peakAngle: 88, peakThreshold: 0.8,
    minRom: 35, minRepMs: 500, maxRepMs: 8000, dwellMs: 80, visibility: 0.55, mode: 'per_side',
    form: ['torso_swing'], cue: {
      start: 'Face the camera with arms at your sides.',
      working: 'Raise out to the side without shrugging.',
      peak: 'About shoulder height, then lower.',
      lost: 'Keep your shoulders and elbows in view.',
    },
  },
  front_raise: {
    id: 'front_raise', label: 'Front raise', camera: 'side',
    joints: { left: [LM.leftHip, LM.leftShoulder, LM.leftElbow], right: [LM.rightHip, LM.rightShoulder, LM.rightElbow] },
    startAngle: 12, peakAngle: 85, peakThreshold: 0.8,
    minRom: 35, minRepMs: 500, maxRepMs: 8000, dwellMs: 80, visibility: 0.55, mode: 'per_side',
    form: ['torso_swing'], cue: {
      start: 'Stand side-on with arms down.',
      working: 'Raise forward without leaning back.',
      peak: 'About shoulder height, then lower.',
      lost: 'Keep your shoulders and elbows in view.',
    },
  },
  calf_raise: {
    id: 'calf_raise', label: 'Calf raise', camera: 'side',
    joints: { left: [LM.leftKnee, LM.leftAnkle, LM.leftFootIndex], right: [LM.rightKnee, LM.rightAnkle, LM.rightFootIndex] },
    startAngle: 110, peakAngle: 140, peakThreshold: 0.8,
    minRom: 15, minRepMs: 400, maxRepMs: 6000, dwellMs: 80, visibility: 0.5, mode: 'bilateral',
    form: [], cue: {
      start: 'Stand side-on with knee, ankle and foot visible.',
      working: 'Rise onto the balls of the feet.',
      peak: 'Pause at the top, then lower slowly.',
      lost: 'Move so knee, ankle and foot stay visible.',
    },
  },
  core_flexion: {
    id: 'core_flexion', label: 'Core flexion', camera: 'side',
    joints: { left: [LM.leftShoulder, LM.leftHip, LM.leftKnee], right: [LM.rightShoulder, LM.rightHip, LM.rightKnee] },
    startAngle: 168, peakAngle: 100, peakThreshold: 0.8,
    minRom: 30, minRepMs: 500, maxRepMs: 8000, dwellMs: 80, visibility: 0.55, mode: 'bilateral', ownRange: true,
    form: [], cue: {
      start: 'Set up side-on with shoulder, hip and knee visible.',
      working: 'Curl the ribs toward the hips.',
      peak: 'Squeeze, then lower under control.',
      lost: 'Move so shoulder, hip and knee stay visible.',
    },
  },
  crunch: {
    id: 'crunch', label: 'Crunch', camera: 'side',
    joints: { left: [LM.leftShoulder, LM.leftHip, LM.leftKnee], right: [LM.rightShoulder, LM.rightHip, LM.rightKnee] },
    startAngle: 130, peakAngle: 100, peakThreshold: 0.8,
    minRom: 15, minRepMs: 400, maxRepMs: 9000, dwellMs: 0, visibility: 0.5, mode: 'bilateral', ownRange: true,
    form: [], cue: {
      start: 'Set up side-on with shoulder, hip and knee visible.',
      working: 'Curl the ribs toward the hips.',
      peak: 'Pause, then return under control.',
      lost: 'Keep shoulder, hip and knee visible.',
    },
  },
  leg_curl: {
    id: 'leg_curl', label: 'Leg curl', camera: 'side',
    joints: { left: [LM.leftHip, LM.leftKnee, LM.leftAnkle], right: [LM.rightHip, LM.rightKnee, LM.rightAnkle] },
    startAngle: 165, peakAngle: 80, peakThreshold: 0.8,
    minRom: 40, minRepMs: 400, maxRepMs: 9000, dwellMs: 0, visibility: 0.5, mode: 'per_side',
    form: [], cue: {
      start: 'Set up side-on with hip, knee and ankle visible.',
      working: 'Bend the knee without lifting the hips.',
      peak: 'Pause, then return under control.',
      lost: 'Keep hip, knee and ankle visible.',
    },
  },
  leg_extension: {
    id: 'leg_extension', label: 'Leg extension', camera: 'side',
    joints: { left: [LM.leftHip, LM.leftKnee, LM.leftAnkle], right: [LM.rightHip, LM.rightKnee, LM.rightAnkle] },
    startAngle: 95, peakAngle: 160, peakThreshold: 0.8,
    minRom: 40, minRepMs: 400, maxRepMs: 9000, dwellMs: 0, visibility: 0.5, mode: 'per_side',
    form: [], cue: {
      start: 'Set up side-on with hip, knee and ankle visible.',
      working: 'Straighten the knee under control.',
      peak: 'Pause, then return under control.',
      lost: 'Keep hip, knee and ankle visible.',
    },
  },
  hip_extension: {
    id: 'hip_extension', label: 'Hip and back extension', camera: 'side',
    joints: { left: [LM.leftShoulder, LM.leftHip, LM.leftKnee], right: [LM.rightShoulder, LM.rightHip, LM.rightKnee] },
    startAngle: 120, peakAngle: 170, peakThreshold: 0.8,
    minRom: 20, minRepMs: 400, maxRepMs: 9000, dwellMs: 0, visibility: 0.5, mode: 'per_side', ownRange: true,
    form: [], cue: {
      start: 'Set up side-on with shoulder, hip and knee visible.',
      working: 'Extend from the hip without arching the lower back.',
      peak: 'Pause, then return under control.',
      lost: 'Keep shoulder, hip and knee visible.',
    },
  },
  reverse_fly: {
    id: 'reverse_fly', label: 'Reverse fly', camera: 'front',
    joints: { left: [LM.leftElbow, LM.leftShoulder, LM.rightShoulder], right: [LM.rightElbow, LM.rightShoulder, LM.leftShoulder] },
    startAngle: 90, peakAngle: 165, peakThreshold: 0.8,
    minRom: 35, minRepMs: 400, maxRepMs: 9000, dwellMs: 0, visibility: 0.5, mode: 'per_side', ownRange: true,
    form: [], cue: {
      start: 'Set up facing the camera with both shoulders and a working elbow visible.',
      working: 'Open the arms wide without swinging.',
      peak: 'Pause, then return under control.',
      lost: 'Keep both shoulders and a working elbow visible.',
    },
  },
  pullover: {
    id: 'pullover', label: 'Straight-arm pull', camera: 'side',
    joints: { left: [LM.leftHip, LM.leftShoulder, LM.leftElbow], right: [LM.rightHip, LM.rightShoulder, LM.rightElbow] },
    startAngle: 150, peakAngle: 50, peakThreshold: 0.8,
    minRom: 35, minRepMs: 400, maxRepMs: 9000, dwellMs: 0, visibility: 0.5, mode: 'per_side', ownRange: true,
    form: [], cue: {
      start: 'Set up side-on with your shoulder and elbow visible.',
      working: 'Move from the shoulder with long arms.',
      peak: 'Pause, then return under control.',
      lost: 'Keep your shoulder and elbow in view.',
    },
  },
  upright_row: {
    id: 'upright_row', label: 'Upright row', camera: 'front',
    joints: { left: [LM.leftShoulder, LM.leftElbow, LM.leftWrist], right: [LM.rightShoulder, LM.rightElbow, LM.rightWrist] },
    startAngle: 160, peakAngle: 75, peakThreshold: 0.8,
    minRom: 45, minRepMs: 400, maxRepMs: 9000, dwellMs: 0, visibility: 0.5, mode: 'per_side',
    form: [], cue: {
      start: 'Set up facing the camera with shoulders, elbows and wrists visible.',
      working: 'Lead with the elbows, no higher than the shoulders.',
      peak: 'Pause, then return under control.',
      lost: 'Keep shoulders, elbows and wrists visible.',
    },
  },
  leg_abduction: {
    id: 'leg_abduction', label: 'Leg abduction', camera: 'front',
    joints: { left: [LM.rightHip, LM.leftHip, LM.leftKnee], right: [LM.leftHip, LM.rightHip, LM.rightKnee] },
    startAngle: 90, peakAngle: 120, peakThreshold: 0.8,
    minRom: 15, minRepMs: 400, maxRepMs: 9000, dwellMs: 0, visibility: 0.5, mode: 'per_side', ownRange: true,
    form: [], cue: {
      start: 'Set up facing the camera with both hips and the working knee visible.',
      working: 'Lift the leg out without tilting the hips.',
      peak: 'Pause, then return under control.',
      lost: 'Keep both hips and the working knee visible.',
    },
  },
  hip_adduction: {
    id: 'hip_adduction', label: 'Hip adduction', camera: 'front',
    joints: { left: [LM.rightHip, LM.leftHip, LM.leftKnee], right: [LM.leftHip, LM.rightHip, LM.rightKnee] },
    startAngle: 130, peakAngle: 95, peakThreshold: 0.8,
    minRom: 15, minRepMs: 400, maxRepMs: 9000, dwellMs: 0, visibility: 0.5, mode: 'per_side', ownRange: true,
    form: [], cue: {
      start: 'Set up facing the camera with both hips and the working knee visible.',
      working: 'Bring the knee in under control.',
      peak: 'Pause, then return under control.',
      lost: 'Keep both hips and the working knee visible.',
    },
  },
  core_isometric: {
    id: 'core_isometric', label: 'Core hold', camera: 'side',
    joints: { left: [LM.leftShoulder, LM.leftHip, LM.leftAnkle], right: [LM.rightShoulder, LM.rightHip, LM.rightAnkle] },
    startAngle: 178, peakAngle: 165, peakThreshold: 0.8,
    minRom: 0, minRepMs: 0, maxRepMs: 0, dwellMs: 0, visibility: 0.55, mode: 'hold',
    hold: { minAngle: 155, maxAngle: 200, minHoldMs: 5000, maxDriftDeg: 10 },
    form: ['body_line'], cue: {
      start: 'Set up side-on with shoulder, hip and ankle visible.',
      working: 'Hold a straight line from ear to ankle.',
      peak: 'Breathe steadily; the timer runs while the line holds.',
      lost: 'Move so shoulder, hip and ankle stay visible.',
    },
  },
  wrist_curl: {
    id: 'wrist_curl', label: 'Wrist curl', camera: 'side',
    joints: { left: [LM.leftElbow, LM.leftWrist, LM.leftIndex], right: [LM.rightElbow, LM.rightWrist, LM.rightIndex] },
    startAngle: 170, peakAngle: 120, peakThreshold: 0.7,
    minRom: 30, minRepMs: 400, maxRepMs: 9000, dwellMs: 0, visibility: 0.5, mode: 'per_side', ownRange: true, smallMotion: true,
    form: [], cue: {
      start: 'Bring your forearm and hand close to the camera, side-on.',
      working: 'Bend at the wrist only.',
      peak: 'Lower under control.',
      lost: 'Keep your elbow, wrist and fingers in view.',
    },
  },
  shrug: {
    id: 'shrug', label: 'Shrug', camera: 'front',
    joints: { left: [LM.leftEar, LM.leftShoulder, LM.rightShoulder], right: [LM.rightEar, LM.rightShoulder, LM.leftShoulder] },
    startAngle: 60, peakAngle: 40, peakThreshold: 0.7,
    minRom: 15, minRepMs: 400, maxRepMs: 9000, dwellMs: 0, visibility: 0.5, mode: 'bilateral', ownRange: true, smallMotion: true,
    form: [], cue: {
      start: 'Face the camera with your head and shoulders close and clear.',
      working: 'Lift your shoulders straight up.',
      peak: 'Pause, then lower under control.',
      lost: 'Keep your head and both shoulders in view.',
    },
  },
  whole_body: {
    id: 'whole_body', label: 'Whole-body movement', camera: 'front',
    joints: { left: [LM.leftHip, LM.leftShoulder, LM.leftElbow], right: [LM.rightHip, LM.rightShoulder, LM.rightElbow] },
    startAngle: 20, peakAngle: 90, peakThreshold: 0.7,
    minRom: 20, minRepMs: 400, maxRepMs: 15000, dwellMs: 0, visibility: 0.5, mode: 'bilateral', ownRange: true, wholeBody: true,
    form: [], cue: {
      start: 'Step back until your whole body is in view.',
      working: 'Repeat the movement at a steady rhythm. The count appears after three reps.',
      peak: 'Return to where you started.',
      lost: 'Step back until your whole body is in view.',
    },
  },
  timed_hold: {
    id: 'timed_hold', label: 'Timed hold', camera: 'side',
    joints: { left: [LM.leftShoulder, LM.leftHip, LM.leftKnee], right: [LM.rightShoulder, LM.rightHip, LM.rightKnee] },
    startAngle: 170, peakAngle: 90, peakThreshold: 0.8,
    minRom: 0, minRepMs: 0, maxRepMs: 0, dwellMs: 0, visibility: 0.45, mode: 'hold',
    hold: { minAngle: 0, maxAngle: 200, minHoldMs: 5000, maxDriftDeg: 30 },
    form: [], cue: {
      start: 'Show your shoulders, hips and knees, then ease into position.',
      working: 'Ease into position without forcing it.',
      peak: 'Breathe steadily; the timer runs while you hold.',
      lost: 'Keep your shoulders, hips and knees in view.',
    },
  },
  timed_activity: {
    id: 'timed_activity', label: 'Timed activity', camera: 'side',
    joints: { left: [LM.leftShoulder, LM.leftHip, LM.leftKnee], right: [LM.rightShoulder, LM.rightHip, LM.rightKnee] },
    startAngle: 170, peakAngle: 90, peakThreshold: 0.8,
    minRom: 0, minRepMs: 0, maxRepMs: 0, dwellMs: 0, visibility: 0.45, mode: 'hold',
    hold: { minAngle: 0, maxAngle: 200, minHoldMs: 10000, maxDriftDeg: 200 },
    form: [], cue: {
      start: 'Place the phone so your shoulders, hips and knees stay in view.',
      working: 'Keep going at a pace you can hold.',
      peak: 'Keep going; the timer runs while you are in view.',
      lost: 'Move back into view to keep the timer running.',
    },
  },
  jumping_jack: {
    id: 'jumping_jack', label: 'Jumping jack', camera: 'front',
    joints: { left: [LM.leftHip, LM.leftShoulder, LM.leftElbow], right: [LM.rightHip, LM.rightShoulder, LM.rightElbow] },
    startAngle: 15, peakAngle: 150, peakThreshold: 0.8,
    minRom: 60, minRepMs: 250, maxRepMs: 3000, dwellMs: 60, visibility: 0.5, mode: 'per_side',
    form: [], cue: {
      start: 'Face the camera with your whole body in view.',
      working: 'Sweep the arms up as the feet travel out.',
      peak: 'Arms overhead, then return.',
      lost: 'Step back so your arms and legs stay visible.',
    },
  },
  mountain_climber: {
    id: 'mountain_climber', label: 'Mountain climber', camera: 'side',
    joints: { left: [LM.leftHip, LM.leftKnee, LM.leftAnkle], right: [LM.rightHip, LM.rightKnee, LM.rightAnkle] },
    startAngle: 170, peakAngle: 95, peakThreshold: 0.78,
    minRom: 45, minRepMs: 250, maxRepMs: 3000, dwellMs: 60, visibility: 0.5, mode: 'per_side',
    form: [], cue: {
      start: 'Set up side-on with hips, knees and ankles visible.',
      working: 'Drive one knee toward the chest.',
      peak: 'Switch sides at a steady rhythm.',
      lost: 'Move so hip, knee and ankle stay visible.',
    },
  },
  high_knees: {
    id: 'high_knees', label: 'High knees', camera: 'side',
    joints: { left: [LM.leftHip, LM.leftKnee, LM.leftAnkle], right: [LM.rightHip, LM.rightKnee, LM.rightAnkle] },
    startAngle: 172, peakAngle: 80, peakThreshold: 0.78,
    minRom: 55, minRepMs: 250, maxRepMs: 3000, dwellMs: 60, visibility: 0.5, mode: 'per_side',
    form: [], cue: {
      start: 'Stand side-on with hips, knees and ankles visible.',
      working: 'Drive the knee up.',
      peak: 'Alternate sides at a steady rhythm.',
      lost: 'Step back so hip, knee and ankle stay visible.',
    },
  },
};


export const TRACKING_FRAME_RATES = { fast: 15, normal: 10, fastDegraded: 10, normalDegraded: 5, slowInferenceMs: 80, recoveredInferenceMs: 60, recoverAfterMs: 5000, paceFrames: 9, preview: 30, readiness: 5, readinessDegraded: 2.5 } as const;
/** Pictures a second under which recorded sets were miscounted clearly more often (ml/reports/REP_COUNTER_V3.md). Quick moves are patterns that allow a rep in a quarter second; their limit comes from high knees and mountain climbers. */
export const LEAST_FPS = { quick: 12, other: 8 } as const;
/** Tells when the phone has been too slow for a while. The middle gap is used, so one stall or a camera restart does not count. */
export function createPaceCheck(leastFps: number, pictures = 15) {
  const gaps: number[] = [];
  let last: number | null = null;
  return (now: number) => {
    if (last !== null && now > last) gaps.push(now - last);
    if (gaps.length > pictures) gaps.shift();
    last = now;
    return gaps.length === pictures && [...gaps].sort((a, b) => a - b)[pictures >> 1] > 1000 / leastFps;
  };
}
export const FRAME_GUIDANCE = { bodyVisibility: 0.5, bodyPoints: 6, visibility: 0.4, armSpan: 0.12, minHeight: 0.35, maxHeight: 0.95 } as const;
export const POSE_HOLD_MS = 600;
/** A bone appears once both ends are clearly seen and stays until one is really lost, so it cannot blink at the edge. */
export const DRAW_VISIBILITY = 0.4;
export const DRAW_APPEAR = 0.55;
export const CAMERA_CONFIDENCE = 0.35;
export const TRACKING_UI_UPDATE_MS = 200;
export const POSE_CUE_TIMING = { minimumDisplayMs: 1500, repeatSpeechMs: 4000 } as const;
export const GATE_TIMING = { startMs: 3000, resumeMs: 700, flickerMs: 2000, lostMs: 3000, countdownSteps: 3, stepMs: 1000 } as const;
export const MIN_DRAW_LANDMARKS = 29;
export const CUE_PRIORITY = { alignment: 3, depth: 2, tempo: 1 } as const;
export const FILTER_RESET_MS = 1500;
export const ENGINE_THRESHOLDS = { lostMs: 3000, holdGapMs: 1000, catchUpMs: 700, partialRomShare: 0.3, frontRatio: 0.4, jointSeenShare: 0.6, leastRomShare: 0.5, fastestShare: 0.7, slowestShare: 2, sameRepMs: 180, sameRepShare: 0.35, glitchTrust: 0.7, kneeValgusTorso: 0.375, kneeToeTorso: 0.667, bodyLineDegrees: 155, spineDegrees: 150, torsoLeanRatio: 0.28, barTiltDegrees: 30 } as const;
export const LANDMARK_FILTER_DEFAULTS = {
  slow: { minCutoff: 1.5, beta: 3 },
  fast: { minCutoff: 1.5, beta: 0.05 },
  derivativeCutoff: 1,
} as const;
