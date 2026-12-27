import { describe, expect, it, vi } from 'vitest';
import { FoodScanService } from './foodscan.service.js';
import { findOnWeb } from './services/web-nutrition.js';

vi.mock('./services/web-nutrition.js', async original => ({ ...await original<object>(), findOnWeb: vi.fn() }));

describe('scan nutrition fallback', () => {
  it('uses web research when the food is not in USDA', async () => {
    vi.stubEnv('JWT_SECRET', 'a sufficiently long test secret for evidence');
    vi.mocked(findOnWeb).mockResolvedValue({ entry: { name: 'Regional dish', url: 'https://example.org/dish', kcal: 150, protein: 8, carbs: 20, fat: 4 }, agree: false });
    const vision = { detectFoods: vi.fn().mockResolvedValue([{ food_name: 'regional dish', est_weight_g: 200, confidence: 0.8 }]) };
    const usda = { lookupFood: vi.fn().mockResolvedValue(undefined) };
    const schemas = { normalizeImagePayload: () => ({ base64: 'AAAA', mimeType: 'image/jpeg' }) };
    const service = new FoodScanService({ value: {} } as never, schemas as never, vision as never, usda as never);
    try {
      const result = await service.analyze({ image: 'AAAA' }, 'test', undefined, 'user-one');
      expect(findOnWeb).toHaveBeenCalledWith(['regional dish'], undefined, undefined);
      expect(result.items[0]).toMatchObject({ found: true, nutrition_ref: expect.stringMatching(/^web:/), kcal: 300, protein_g: 16 });
    } finally {
      vi.unstubAllEnvs();
      vi.resetAllMocks();
    }
  });
});
