import { describe, expect, it } from 'vitest';
import { generateProceduralSettlements, generateWorld } from '@terra/core';
import { DEFAULT_WORLD_CONFIG, WORLD_PRESETS } from '@terra/world-config';

describe('procedural settlements and landmarks', () => {
  it('generates bit-identical settlement placements for the same seed and world', () => {
    const cfg = {
      ...DEFAULT_WORLD_CONFIG,
      general: { ...DEFAULT_WORLD_CONFIG.general, resolution: 128 as const },
    };
    const { data } = generateWorld(cfg);

    const a = generateProceduralSettlements(data, {
      seed: cfg.general.seed,
      seaLevel: cfg.water.seaLevel,
    });
    const b = generateProceduralSettlements(data, {
      seed: cfg.general.seed,
      seaLevel: cfg.water.seaLevel,
    });

    expect(a).toEqual(b);
    expect(a.length).toBeGreaterThan(0);
  });

  it('places all land buildings strictly on dry terrain with valid normalized coordinates', () => {
    const cfg = {
      ...DEFAULT_WORLD_CONFIG,
      general: { ...DEFAULT_WORLD_CONFIG.general, resolution: 128 as const },
    };
    const { data } = generateWorld(cfg);
    const sites = generateProceduralSettlements(data, {
      seed: cfg.general.seed,
      seaLevel: cfg.water.seaLevel,
    });

    for (const site of sites) {
      expect(site.u).toBeGreaterThanOrEqual(0);
      expect(site.u).toBeLessThanOrEqual(1);
      expect(site.v).toBeGreaterThanOrEqual(0);
      expect(site.v).toBeLessThanOrEqual(1);
      expect(site.buildings.length).toBeGreaterThan(0);

      for (const b of site.buildings) {
        expect(b.u).toBeGreaterThanOrEqual(0);
        expect(b.u).toBeLessThanOrEqual(1);
        expect(b.v).toBeGreaterThanOrEqual(0);
        expect(b.v).toBeLessThanOrEqual(1);
        if (b.kind !== 'pier') {
          const gx = Math.round(b.u * (data.resolution - 1));
          const gy = Math.round(b.v * (data.resolution - 1));
          expect(data.waterMask[gy * data.resolution + gx]).toBe(0);
        }
      }
    }
  });

  it('runs cleanly across all 7 curated world presets', () => {
    for (const preset of WORLD_PRESETS) {
      const cfg = {
        ...preset.config,
        general: { ...preset.config.general, resolution: 128 as const },
      };
      const { data } = generateWorld(cfg);
      const sites = generateProceduralSettlements(data, {
        seed: cfg.general.seed,
        seaLevel: cfg.water.seaLevel,
      });

      expect(sites.length, `Expected at least 1 settlement site on ${preset.id}`).toBeGreaterThan(0);

      const lighthouseCount = sites
        .flatMap((s) => s.buildings)
        .filter((b) => b.kind === 'lighthouse').length;
      const watchtowerCount = sites.filter((s) => s.kind === 'watchtower').length;
      expect(lighthouseCount, `Expected at most 1 lighthouse on ${preset.id}`).toBeLessThanOrEqual(1);
      expect(watchtowerCount, `Expected at most 1 watchtower on ${preset.id}`).toBeLessThanOrEqual(1);
    }
  });
});
