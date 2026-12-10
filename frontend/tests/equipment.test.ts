import test from 'node:test';
import assert from 'node:assert/strict';
import { EQUIPMENT_CATEGORIES, EQUIPMENT_CHOICES, equipmentLabel, ownsEquipment, toggleEquipmentChoice } from '../lib/equipment.ts';

test('offers Full Gym plus every catalog equipment type, grouped by category', () => {
  assert.equal(EQUIPMENT_CHOICES[0].label, 'Full Gym');
  const rest = EQUIPMENT_CHOICES.slice(1);
  assert.equal(rest.length, 30);
  assert.ok(rest.every(choice => choice.category && EQUIPMENT_CATEGORIES.includes(choice.category)));
  assert.equal(new Set(EQUIPMENT_CHOICES.map(choice => choice.value)).size, EQUIPMENT_CHOICES.length);
  for (const category of EQUIPMENT_CATEGORIES) assert.ok(rest.some(choice => choice.category === category), category);
  // Older saves keep their stored values.
  for (const value of ['Barbell', 'Dumbbells', 'Bodyweight only', 'Kettlebell', 'Cable', 'Machine', 'Smith machine', 'EZ bar', 'Pull-up bar', 'Resistance bands']) assert.ok(EQUIPMENT_CHOICES.some(choice => choice.value === value), value);
});

test('labels stored and catalog values, keeping unknown ones', () => {
  assert.equal(equipmentLabel('Dumbbells'), 'Dumbbell');
  assert.equal(equipmentLabel('Bodyweight only'), 'Bodyweight');
  assert.equal(equipmentLabel('Resistance bands'), 'Resistance Band');
  assert.equal(equipmentLabel('smith machine'), 'Smith Machine');
  assert.equal(equipmentLabel('Stair climber'), 'Stair Climber');
  assert.equal(equipmentLabel('tractor'), 'tractor');
});

test('matches owned equipment, with bodyweight and Full gym always fitting', () => {
  assert.equal(ownsEquipment(['Dumbbells'], 'Dumbbells'), true);
  assert.equal(ownsEquipment(['Dumbbells'], 'Barbell'), false);
  assert.equal(ownsEquipment(['Bodyweight only'], 'Bodyweight'), true);
  assert.equal(ownsEquipment(['Full gym'], 'Smith machine'), true);
  assert.equal(ownsEquipment(['EZ bar'], 'EZ bar'), true);
});

test('Full gym is exclusive', () => {
  assert.deepEqual(toggleEquipmentChoice(['Barbell', 'Cable'], 'Full gym'), ['Full gym']);
  assert.deepEqual(toggleEquipmentChoice(['Full gym'], 'Kettlebell'), ['Kettlebell']);
  assert.deepEqual(toggleEquipmentChoice(['Kettlebell'], 'Kettlebell'), []);
});
