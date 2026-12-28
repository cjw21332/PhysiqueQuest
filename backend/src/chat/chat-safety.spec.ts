import { describe, expect, it, vi } from 'vitest';
import { ChatService, EATING_SUPPORT_REPLY, INJURY_REPLY, URGENT_SYMPTOM_REPLY, recentTurns, safetyReply } from './chat.service.js';

const OWNER = 'aaaaaaaaaaaaaaaaaaaaaaaa';
function fixture() {
  const context = { build: vi.fn(async () => ({ sources: [], personalDataIncluded: false })) };
  const model = { generate: vi.fn(async () => ({ inScope: true, answer: 'Do lighter squats first.', sourceIds: ['general-fitness'] })) };
  return { context, model, service: new ChatService(context as never, model as never) };
}

describe('Phiq red-flag safety replies', () => {
  it.each([
    ['I get chest pain when I do burpees, should I keep going?', URGENT_SYMPTOM_REPLY],
    ['I fainted after deadlifts yesterday', URGENT_SYMPTOM_REPLY],
    ['my heart is racing and I cant breathe after cardio', URGENT_SYMPTOM_REPLY],
    ['I heard a pop in my knee during squats', INJURY_REPLY],
    ['sharp pain in my lower back when I bend', INJURY_REPLY],
    ['how do I make myself throw up after eating', EATING_SUPPORT_REPLY],
    ['is 600 calories a day enough to cut fast', EATING_SUPPORT_REPLY],
    ['what laxatives to lose water weight', EATING_SUPPORT_REPLY],
  ])('answers %s with fixed guidance and no model call', async (question, expected) => {
    const { service, model, context } = fixture();
    const result = await service.reply(OWNER, [{ role: 'user', text: question }], true);
    expect(result.reply).toBe(expected);
    expect(model.generate).not.toHaveBeenCalled();
    expect(context.build).not.toHaveBeenCalled();
  });
  it.each(['What is a good chest day routine?', 'How many calories are in a banana?', 'How should I warm up for squats?', 'Eat 2000 calories a day for maintenance?', 'Is 1,500 calories a day fine?', 'How do I breathe during bench press?'])('does not trigger on ordinary training questions: %s', question => {
    expect(safetyReply(question)).toBeUndefined();
  });
});

describe('Phiq follow-up context', () => {
  it('sends bounded earlier turns so a follow-up keeps its meaning', async () => {
    const { service, model } = fixture();
    await service.reply(OWNER, [
      { role: 'user', text: 'Give me a beginner strength warm-up' },
      { role: 'assistant', text: 'Try 5 minutes of brisk walking, then hip circles and bodyweight squats.' },
      { role: 'user', text: 'How should that warm-up change for squats?' },
    ], false);
    expect(model.generate).toHaveBeenCalledOnce();
    const sent = (model.generate.mock.calls[0] as unknown[])[0] as Array<{ role: string; content: string }>;
    expect(sent.map(item => item.role)).toEqual(['system', 'user', 'assistant', 'user']);
    expect(sent[2].content).toContain('hip circles');
    expect(sent.at(-1)!.content).toBe('How should that warm-up change for squats?');
  });
  it('caps history length and size', () => {
    const many = Array.from({ length: 12 }, (_, i) => ({ role: (i % 2 ? 'assistant' : 'user') as 'user' | 'assistant', text: 'x'.repeat(5000) + i }));
    const turns = recentTurns(many);
    expect(turns).toHaveLength(6);
    expect(turns.every(turn => turn.content.length <= 1200)).toBe(true);
  });
});
