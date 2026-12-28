import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const source = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('meal scanning offers camera capture and photo upload into the same analysis flow', async () => {
  const scan = await source('sections/Scan/ScanSection.tsx');
  const dashboard = await source('sections/Scan/NutritionDashboard.tsx');

  assert.match(dashboard, /onClick=\{onScan\}/);
  assert.match(scan, /onScan=\{\(\)=>openCamera\('meal'\)\}/);
  const camera = await source('sections/Scan/FoodCamera.tsx');
  assert.match(camera, /getUserMedia/);
  assert.match(camera, /track\.stop\(\)/);
  assert.match(camera, /canvas\.toBlob/);
  assert.match(camera, /Analyse meal/);
  assert.match(scan, /aria-label="Upload a meal photo"/);
  assert.match(scan, /setCameraOpen\(true\)/);
  assert.match(scan, /onUpload=\{\(\)=>\{scanMode\.current=.meal.;uploadInput\.current\?\.click\(\);\}\}/);
  assert.match(scan, /onCapture=\{\(file,description\)=>\{setCameraOpen\(false\);onPhoto\(file,description\);\}\}/);
  // A nutrition label photo has no meal description and goes to the label reader.
  assert.match(scan, /scanMode\.current==='label' \? await api\.analyzeLabel\(/);
  assert.match(camera, /!label && <label/);
  assert.match(scan, /setUploadPending\(file\)/);
  assert.match(scan, /setUploadPending\(null\);onPhoto\(uploadPending,description\)/);
  const confirmation = await source('sections/Scan/PhotoConfirmation.tsx');
  assert.match(confirmation, /!label && <label/);
  assert.match(confirmation, /Your photo is sent to our AI service to identify the food/);
  assert.match(confirmation, /showModal\(\)/);
  assert.match(confirmation, /onCancel=\{event/);
  assert.match(camera, /Your photo (?:is|will be) sent to our AI service to identify the food/);
  assert.match(scan, /api\.analyzeImage\(image, undefined, foodDescription, controller\.signal\)/);
  assert.match(scan, /const retake=.*setCameraOpen\(true\)/);
});

test('photo inputs stay mounted during nutrition refresh and the review opens immediately', async () => {
  const scan = await source('sections/Scan/ScanSection.tsx');

  assert.doesNotMatch(scan, /if\s*\(loading\)\s*return/);
  assert.match(scan, /<FoodCamera/);
  assert.match(scan, /<input ref=\{uploadInput\}/);
  assert.match(scan, /loading && view === 'nutrition'/);
  assert.match(scan, /\{view==='review'&&<ReviewEstimate/);
});

test('dashboard shows calorie and macro targets with live meals and water controls', async () => {
  const scan = await source('sections/Scan/ScanSection.tsx');
  const dashboard = await source('sections/Scan/NutritionDashboard.tsx');
  const types = await source('sections/Scan/types.ts');

  assert.match(types, /nutritionTargets = \{ calories: 2300, protein: 140, carbs: 240, fats: 70 \}/);
  assert.match(dashboard, /nutritionTargets/);
  // Partial totals are shown as partial rather than silently rounded to zero.
  assert.match(dashboard, /shownCalories = calories \?\? knownCalories\.total/);
  assert.match(dashboard, /calories === null \? ', known values only'/);
  assert.match(dashboard, /role="progressbar"/);
  assert.match(dashboard, /onClick=\{onHistory\}/);
  assert.match(dashboard, /<MealDiary readOnly=\{readOnly\} meals=\{meals\} onAdd=\{onAdd\} onEdit=\{onEdit\}/);
  assert.equal((dashboard.match(/<WaterTracker /g) || []).length, 1);
  assert.match(scan, /onWater=\{setWater\}/);
  assert.doesNotMatch(dashboard, /View log|onLogs/);
  assert.match(await source('app/(app)/scan/[view]/page.tsx'), /view === 'today'\) redirect\('\/scan'\)/);
});
