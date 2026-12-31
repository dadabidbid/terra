import { describe, expect, it } from 'vitest';
import { Heightmap } from '@terra/core';

describe('Heightmap', () => {
  it('stores and retrieves values with clamped bounds and bilinear sampling', () => {
    const hm = new Heightmap(4);
    hm.set(0, 0, 0.0);
    hm.set(1, 0, 1.0);
    hm.set(0, 1, 0.0);
    hm.set(1, 1, 1.0);

    expect(hm.get(1, 0)).toBe(1.0);
    expect(hm.get(-5, -5)).toBe(0.0);
    // Midpoint between x=0 and x=1 (u = 0.5 / 3)
    expect(hm.sampleBilinear(0.5 / 3, 0)).toBeCloseTo(0.5, 5);
  });

  it('normalizes arbitrary elevation values into [0, 1]', () => {
    const hm = new Heightmap(3, new Float32Array([10, 20, 30, 15, 25, 35, 20, 30, 50]));
    hm.normalize();

    expect(hm.get(0, 0)).toBeCloseTo(0, 6);
    expect(hm.get(2, 2)).toBeCloseTo(1, 6);
    expect(hm.get(0, 2)).toBeCloseTo(0.25, 6);
  });

  it('reduces high-frequency spikes when smoothed', () => {
    const hm = new Heightmap(5);
    hm.set(2, 2, 1.0);
    const beforePeak = hm.get(2, 2);

    hm.smooth(0.8, 1);
    expect(hm.get(2, 2)).toBeLessThan(beforePeak);
    expect(hm.get(2, 1)).toBeGreaterThan(0);
  });

  it('computes accurate elevation statistics and land/water coverage', () => {
    const hm = new Heightmap(2, new Float32Array([0.1, 0.2, 0.6, 0.9]));
    const stats = hm.computeStats(0.4, 1000);

    expect(stats.min).toBeCloseTo(0.1, 5);
    expect(stats.max).toBeCloseTo(0.9, 5);
    expect(stats.landCoverage).toBeCloseTo(0.5, 5);
    expect(stats.waterCoverage).toBeCloseTo(0.5, 5);
    expect(stats.maxMeters).toBeCloseTo(500, 3);
    expect(stats.minMeters).toBeCloseTo(-300, 3);
  });
});
