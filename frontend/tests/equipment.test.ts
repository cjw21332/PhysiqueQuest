import test from 'node:test';
import assert from 'node:assert/strict';
import { EQUIPMENT_CHOICES, equipmentLabel, ownsEquipment, toggleEquipmentChoice } from '../lib/equipment.ts';

test('offers Full Gym plus the ten Bitalyze equipment items in its order', () => {
  assert.deepEqual(EQUIPMENT_CHOICES.map(choice => choice.label), ['Full Gym', 'Barbell', 'Dumbbell', 'Bodyweight', 'Kettlebell', 'Cable', 'Machine', 'Smith Machine', 'EZ Bar', 'Pull-Up Bar', 'Resistance Band']);
});

test('labels stored and catalog values, keeping unknown ones', () => {
  assert.equal(equipmentLabel('Dumbbells'), 'Dumbbell');
  assert.equal(equipmentLabel('Bodyweight only'), 'Bodyweight');
  assert.equal(equipmentLabel('Resistance bands'), 'Resistance Band');
  assert.equal(equipmentLabel('smith machine'), 'Smith Machine');
  assert.equal(equipmentLabel('stepmill machine'), 'stepmill machine');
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
