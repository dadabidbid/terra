import { describe, expect, it } from 'vitest';
import {
  createDomainWarpedNoise2D,
  createFbm2D,
  createPerlinNoise2D,
  createRidgedFbm2D,
  createSimplexNoise2D,
  createValueNoise2D,
  type Noise2D,
} from '@terra/core';

function sampleGrid(fn: Noise2D, size = 16): number[] {
  const out: number[] = [];
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      out.push(fn(x * 0.23 - 1.5, y * 0.27 - 1.2));
    }
  }
  return out;
}

describe('2D procedural noise functions', () => {
  const factories: readonly [string, (seed: string) => Noise2D][] = [
    ['Value noise', createValueNoise2D],
    ['Perlin noise', createPerlinNoise2D],
    ['Simplex noise', createSimplexNoise2D],
  ];

  for (const [label, createFn] of factories) {
    it(`${label} is deterministic, bounded in [-1, 1], and varies by seed`, () => {
      const a = createFn('TERRA-NOISE-A');
      const aRepeat = createFn('TERRA-NOISE-A');
      const b = createFn('TERRA-NOISE-B');

      const gridA = sampleGrid(a);
      const gridARepeat = sampleGrid(aRepeat);
      const gridB = sampleGrid(b);

      expect(gridA).toEqual(gridARepeat);
      expect(gridA).not.toEqual(gridB);

      for (const value of gridA) {
        expect(Number.isFinite(value)).toBe(true);
        expect(value).toBeGreaterThanOrEqual(-1);
        expect(value).toBeLessThanOrEqual(1);
      }

      // Ensure non-constant field
      const min = Math.min(...gridA);
      const max = Math.max(...gridA);
      expect(max - min).toBeGreaterThan(0.3);
    });
  }

  it('produces smooth continuous transitions for nearby coordinates', () => {
    const simplex = createSimplexNoise2D('CONTINUITY');
    const v1 = simplex(1.25, -0.75);
    const v2 = simplex(1.251, -0.75);
    expect(Math.abs(v1 - v2)).toBeLessThan(0.02);
  });

  it('normalizes fBm output within [-amplitude, amplitude]', () => {
    const fbm = createFbm2D(createSimplexNoise2D('FBM-SEED'), {
      frequency: 2.0,
      amplitude: 1.0,
      octaves: 6,
      persistence: 0.5,
      lacunarity: 2.0,
    });

    const values = sampleGrid(fbm, 24);
    for (const v of values) {
      expect(v).toBeGreaterThanOrEqual(-1);
      expect(v).toBeLessThanOrEqual(1);
    }
  });

  it('produces bounded non-negative values for Ridged fBm', () => {
    const ridged = createRidgedFbm2D(createSimplexNoise2D('RIDGE-SEED'), {
      frequency: 1.8,
      amplitude: 1.0,
      octaves: 5,
    });

    const values = sampleGrid(ridged, 20);
    for (const v of values) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
    }
  });

  it('produces deterministic domain-warped noise distinct from unwarped noise', () => {
    const base = createFbm2D(createSimplexNoise2D('WARP-BASE'), { octaves: 4 });
    const warpedA = createDomainWarpedNoise2D(base, 'WARP-SEED', { strength: 0.45 });
    const warpedARepeat = createDomainWarpedNoise2D(base, 'WARP-SEED', { strength: 0.45 });

    const gridBase = sampleGrid(base, 12);
    const gridWarped = sampleGrid(warpedA, 12);
    const gridWarpedRepeat = sampleGrid(warpedARepeat, 12);

    expect(gridWarped).toEqual(gridWarpedRepeat);
    expect(gridWarped).not.toEqual(gridBase);
  });
});
