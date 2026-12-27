import { describe, expect, it, vi } from 'vitest';
import { CHAT_FIXTURE_OWNER, createChatFixture } from './testing/chat-fixture.js';
import { asksAboutTraining, trainingAnswer } from './chat-training-answers.js';

const set = (exercise: string, reps: number, extra = {}) => ({ exercise, reps, loadValue: 40, loadUnit: 'kg', setType: 'normal', ...extra });
const form = (full: number, short: number, clean: number, issue?: string, times = 0) => ({ detectedReps: full + short, form: { full, short, clean, flagged: Array.from({ length: times }, (_, i) => ({ rep: i + 1, issues: [issue] })) } });
const data = { today: '2026-12-27', activeWorkout: null, sessions: [
  { date: '2026-12-27', completedSets: [set('Barbell full squat', 5, { setType: 'warmup' }), set('Barbell full squat', 10, form(10, 0, 8, 'knee_valgus', 2)), set('Barbell full squat', 10, form(8, 2, 8)), set('Dumbbell biceps curl', 12)] },
  { date: '2026-12-24', completedSets: [set('Barbell full squat', 10, form(10, 0, 5, 'knee_valgus', 5)), set('Goblet squat', 12), set('Pull-up', 8)] },
] };
const ask = (question: string, source: unknown = data) => trainingAnswer(question, source);

describe('training questions', () => {
  it('knows its own questions from teaching and app help', () => {
    for (const q of ['How was my squat today?', 'How is my form?', 'Should I add weight to my squat?', 'What did I do wrong on my curls?', 'How many reps did I do on pull-ups?']) expect(asksAboutTraining(q), q).toBe(true);
    for (const q of ['How do I improve my squat form?', 'What is a proper squat?', 'How does the form check work?', 'How many calories did I eat?', 'What is my personal best for squat?', 'How was my sleep?']) expect(asksAboutTraining(q), q).toBe(false);
  });
  it('answers from the saved sets, without the warm-up, and compares with the time before', () => {
    const reply = ask('How was my squat today?')!;
    expect(reply).toContain('Barbell full squat, today: 2 sets. 10 reps at 40 kg, 10 reps at 40 kg.');
    expect(reply).toContain('Form: 16 of 20 reps clean. To work on: knees in (2 reps), cut short (2 reps).');
    expect(reply).toContain('Before that, on 2026-12-24: 5 of 10 clean.');
    expect(reply).toContain('camera estimates');
  });
  it('says so when there is nothing to answer from', () => {
    expect(ask('How was my deadlift today?')).toBe('I couldn’t find a saved deadlift set today. Sets count once they are saved in Coach.');
    expect(ask('How were my pull ups today?')).toContain('The last one was on 2026-12-24.');
    expect(ask('How was my curl today?')).toContain('No camera form notes were saved');
    expect(ask('How is my form today?', { today: '2026-12-27', sessions: [] })).toContain('couldn’t find a saved workout today');
  });
  it('asks which one instead of guessing, and takes the one named in full', () => {
    const both = { ...data, sessions: [data.sessions[1]] };
    expect(ask('How was my squat?', both)).toBe('Which one do you mean?\n• Barbell full squat\n• Goblet squat');
    expect(ask('How was my goblet squat?', both)).toContain('Goblet squat, on 2026-12-24');
  });
  it('gives weight advice from form, and none it cannot support', () => {
    expect(ask('Should I add weight to my squat?', { ...data, sessions: [data.sessions[1]] })).toContain('Which one');
    expect(ask('Should I add weight to my barbell squat?', { ...data, sessions: [data.sessions[1]] })).toContain('keep the same weight');
    expect(ask('Should I add more weight to my curl?')).toContain('once you reach your target reps');
  });
  it('ignores form from a set the camera miscounted', () => {
    const wrong = { today: '2026-12-27', sessions: [{ date: '2026-12-27', completedSets: [set('Squat', 10, { ...form(14, 0, 2, 'tempo', 12) })] }] };
    expect(ask('How was my squat today?', wrong)).toContain('No camera form notes');
  });
  it('sums up form for the whole session, and follows up on another exercise', () => {
    expect(ask('How was my form today?')).toContain('• Barbell full squat: 16 of 20 reps clean.');
    expect(ask('How was my squat today?\nFollow-up: and my curl?')).toContain('Dumbbell biceps curl, today');
  });
});

describe('through the chat', () => {
  const generate = vi.fn(async () => { throw new Error('the model must not be asked'); });
  it('answers from this account without the model, and only with permission', async () => {
    const { service } = createChatFixture({ generate } as never);
    const ask = (text: string, allowed: boolean) => service.reply(CHAT_FIXTURE_OWNER, [{ role: 'user', text }], allowed);
    const answer = await ask('How was my squat?', true);
    expect(answer.reply).toMatch(/^Squat, (?:today|yesterday): 1 set\. 8 reps at 20 kg\.\nNo camera form notes/);
    expect(answer.sources).toEqual([expect.objectContaining({ id: 'user-workouts' })]);
    expect((await ask('How was my squat?', false)).reply).toContain('Use my saved fitness data');
    const { service: empty } = createChatFixture({ generate } as never, 'empty');
    expect((await empty.reply(CHAT_FIXTURE_OWNER, [{ role: 'user', text: 'How was my squat today?' }], true)).reply).toContain('couldn’t find a saved squat set today');
    expect(generate).not.toHaveBeenCalled();
  });
});
