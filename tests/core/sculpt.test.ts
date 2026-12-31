import { describe, expect, it } from 'vitest';
import {
  applySculptBrush,
  applySculptOverridesToWorld,
  createSculptOverrides,
  hasSculptEdits,
  resampleSculptOverrides,
} from '@terra/core';

describe('heightmap sculpting brushes and non-destructive overrides', () => {
  it('raises and lowers terrain smoothly while recording height deltas in SculptOverrides', () => {
    const res = 32;
    const hm = new Float32Array(res * res).fill(0.5);
    const wm = new Uint8Array(res * res);
    const overrides = createSculptOverrides(res);

    expect(hasSculptEdits(overrides)).toBe(false);

    const raised = applySculptBrush(
      hm,
      res,
      { tool: 'raise', u: 0.5, v: 0.5, radius: 0.15, strength: 0.8 },
      wm,
      overrides
    );
    expect(raised).toBe(true);
    expect(hasSculptEdits(overrides)).toBe(true);

    const centerIdx = 16 * res + 16;
    expect(hm[centerIdx]).toBeGreaterThan(0.5);
    expect(overrides.heightDelta[centerIdx]).toBeGreaterThan(0);
    expect(hm[0]).toBe(0.5);

    const afterRaise = hm[centerIdx]!;
    applySculptBrush(
      hm,
      res,
      { tool: 'lower', u: 0.5, v: 0.5, radius: 0.15, strength: 0.8 },
      wm,
      overrides
    );
    expect(hm[centerIdx]).toBeLessThan(afterRaise);
  });

  it('smooths spikes and flattens terrain toward target elevation', () => {
    const res = 32;
    const hm = new Float32Array(res * res).fill(0.4);
    const centerIdx = 16 * res + 16;
    hm[centerIdx] = 0.95;

    applySculptBrush(hm, res, {
      tool: 'smooth',
      u: 0.5,
      v: 0.5,
      radius: 0.12,
      strength: 0.9,
    });
    expect(hm[centerIdx]).toBeLessThan(0.95);

    applySculptBrush(hm, res, {
      tool: 'flatten',
      u: 0.5,
      v: 0.5,
      radius: 0.18,
      strength: 1.0,
      targetElevation: 0.6,
    });
    expect(Math.abs((hm[centerIdx] ?? 0) - 0.6)).toBeLessThan(0.25);
  });

  it('paints water basins and foliage/clear-foliage masks and preserves them across regeneration', () => {
    const res = 32;
    const hm = new Float32Array(res * res).fill(0.55);
    const wm = new Uint8Array(res * res);
    const overrides = createSculptOverrides(res);

    applySculptBrush(
      hm,
      res,
      { tool: 'water', u: 0.35, v: 0.35, radius: 0.14, strength: 0.8, seaLevel: 0.35 },
      wm,
      overrides
    );
    applySculptBrush(
      hm,
      res,
      { tool: 'foliage', u: 0.7, v: 0.7, radius: 0.14, strength: 0.8, seaLevel: 0.35 },
      wm,
      overrides
    );

    const waterCenter = Math.round(0.35 * 31) * res + Math.round(0.35 * 31);
    const foliageCenter = Math.round(0.7 * 31) * res + Math.round(0.7 * 31);

    expect(wm[waterCenter]).toBe(3);
    expect(overrides.waterPaint[waterCenter]).toBe(1);
    expect(overrides.foliagePaint[foliageCenter]).toBe(1);

    // Simulate a fresh regeneration at a higher resolution (64x64) and re-apply overrides
    const resampled = resampleSculptOverrides(overrides, 64);
    const freshHm = new Float32Array(64 * 64).fill(0.55);
    const freshWm = new Uint8Array(64 * 64);
    applySculptOverridesToWorld(freshHm, freshWm, 64, resampled, 0.35);

    const waterCenter64 = Math.round(0.35 * 63) * 64 + Math.round(0.35 * 63);
    const foliageCenter64 = Math.round(0.7 * 63) * 64 + Math.round(0.7 * 63);

    expect(freshWm[waterCenter64]).toBe(3);
    expect(freshHm[waterCenter64]).toBeLessThan(0.55);
    expect(resampled.foliagePaint[foliageCenter64]).toBe(1);

    // Clearing foliage sets -1
    applySculptBrush(
      hm,
      res,
      { tool: 'clear-foliage', u: 0.7, v: 0.7, radius: 0.14, strength: 0.8 },
      wm,
      overrides
    );
    expect(overrides.foliagePaint[foliageCenter]).toBe(-1);
  });
});
