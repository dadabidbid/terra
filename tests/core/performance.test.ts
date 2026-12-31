import { describe, expect, it } from 'vitest';
import { generateWorld } from '@terra/core';
import { DEFAULT_WORLD_CONFIG } from '@terra/world-config';

describe('generation pipeline performance benchmarks', () => {
  it('completes a full 256x256 eroded world within interactive budget', () => {
    const cfg = {
      ...DEFAULT_WORLD_CONFIG,
      general: { ...DEFAULT_WORLD_CONFIG.general, seed: 'PERF-256', resolution: 256 as const },
    };

    const result = generateWorld(cfg);
    expect(result.data.heightmap.length).toBe(256 * 256);
    // Generous CI-safe ceiling while ensuring interactive responsiveness (< 4s even on slow runners)
    expect(result.metadata.generationTimeMs).toBeLessThan(4000);
  });

  it('produces distinct eroded vs. uneroded relief when toggling erosion', () => {
    const baseCfg = {
      ...DEFAULT_WORLD_CONFIG,
      general: { ...DEFAULT_WORLD_CONFIG.general, seed: 'EROSION-TOGGLE', resolution: 128 as const },
      landmass: { ...DEFAULT_WORLD_CONFIG.landmass, landform: 'solitary-peak' as const },
    };

    const eroded = generateWorld({
      ...baseCfg,
      terrain: {
        ...baseCfg.terrain,
        erosion: { ...baseCfg.terrain.erosion, enabled: true, iterations: 12000 },
      },
    });

    const raw = generateWorld({
      ...baseCfg,
      terrain: {
        ...baseCfg.terrain,
        erosion: { ...baseCfg.terrain.erosion, enabled: false },
      },
    });

    expect(eroded.data.heightmap).not.toEqual(raw.data.heightmap);
  });
});
