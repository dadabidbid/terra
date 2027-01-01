import { describe, expect, it } from 'vitest';
import {
  DEFAULT_WORLD_CONFIG,
  WORLD_PRESETS,
  validateWorldConfig,
} from '@terra/world-config';

describe('world configuration and presets', () => {
  it('validates DEFAULT_WORLD_CONFIG cleanly', () => {
    const result = validateWorldConfig(DEFAULT_WORLD_CONFIG);
    expect(result.valid).toBe(true);
    expect(result.issues).toHaveLength(0);
  });

  it('validates all 7 initial world presets cleanly', () => {
    expect(WORLD_PRESETS.length).toBe(7);

    const uniqueIds = new Set(WORLD_PRESETS.map((p) => p.id));
    expect(uniqueIds.size).toBe(WORLD_PRESETS.length);

    for (const preset of WORLD_PRESETS) {
      const result = validateWorldConfig(preset.config);
      expect(result.valid, `Preset ${preset.id} failed validation`).toBe(true);
    }
  });

  it('reports validation issues for invalid parameters', () => {
    const invalid = {
      ...DEFAULT_WORLD_CONFIG,
      general: { ...DEFAULT_WORLD_CONFIG.general, seed: '   ' },
      water: { ...DEFAULT_WORLD_CONFIG.water, seaLevel: 1.5 },
      terrain: { ...DEFAULT_WORLD_CONFIG.terrain, noiseOctaves: 0 },
      rendering: { ...DEFAULT_WORLD_CONFIG.rendering, fogDensity: 1.8 },
    };

    const result = validateWorldConfig(invalid);
    expect(result.valid).toBe(false);
    expect(result.issues.map((i) => i.path)).toEqual(
      expect.arrayContaining([
        'general.seed',
        'water.seaLevel',
        'terrain.noiseOctaves',
        'rendering.fogDensity',
      ])
    );
  });
});
