import { describe, expect, it } from 'vitest';
import {
  BIOME_IDS,
  Heightmap,
  SeededRandom,
  applyBasicInlandLakes,
  classifyCellBiome,
  computeClimateFields,
  computeCoastDistanceField,
} from '@terra/core';
import { DEFAULT_WORLD_CONFIG } from '@terra/world-config';

describe('climate model and coastal distance', () => {
  it('computes zero distance on ocean cells and increasing distance inland', () => {
    const res = 16;
    const waterMask = new Uint8Array(res * res);
    // Border cells are ocean, interior is land
    for (let y = 0; y < res; y += 1) {
      for (let x = 0; x < res; x += 1) {
        if (x === 0 || y === 0 || x === res - 1 || y === res - 1) {
          waterMask[y * res + x] = 1;
        }
      }
    }

    const dist = computeCoastDistanceField(res, waterMask);
    expect(dist[0]).toBe(0);
    const center = dist[8 * res + 8] ?? 0;
    const edgeLand = dist[1 * res + 1] ?? 0;
    expect(center).toBeGreaterThan(edgeLand);
  });

  it('cools temperatures at higher elevations via lapse rate', () => {
    const res = 16;
    const hm = new Heightmap(res);
    const waterMask = new Uint8Array(res * res);
    for (let y = 0; y < res; y += 1) {
      for (let x = 0; x < res; x += 1) {
        // West half lowland (0.42), east half high peak (0.95)
        hm.set(x, y, x < res / 2 ? 0.42 : 0.95);
      }
    }

    const { temperatureMap } = computeClimateFields(
      hm,
      waterMask,
      0.35,
      { ...DEFAULT_WORLD_CONFIG.climate, temperatureVariation: 0 },
      new SeededRandom('LAPSE-TEST')
    );

    const lowTemp = temperatureMap[8 * res + 2] ?? 0;
    const peakTemp = temperatureMap[8 * res + 13] ?? 0;
    expect(peakTemp).toBeLessThan(lowTemp - 0.25);
  });
});

describe('biome classification rules', () => {
  it('classifies aquatic, coastal, and terrestrial biomes accurately', () => {
    expect(classifyCellBiome(2, 0, 0.5, 0.5)).toBe(BIOME_IDS.DEEP_OCEAN);
    expect(classifyCellBiome(1, 0, 0.5, 0.5)).toBe(BIOME_IDS.SHALLOW_OCEAN);
    expect(classifyCellBiome(3, 0.3, 0.5, 0.7)).toBe(BIOME_IDS.INLAND_LAKE);
    expect(classifyCellBiome(0, 0.02, 0.6, 0.5)).toBe(BIOME_IDS.BEACH);
    expect(classifyCellBiome(0, 0.85, 0.4, 0.5)).toBe(BIOME_IDS.SNOW);
    expect(classifyCellBiome(0, 0.65, 0.4, 0.5)).toBe(BIOME_IDS.MOUNTAIN);
    expect(classifyCellBiome(0, 0.25, 0.12, 0.4)).toBe(BIOME_IDS.TUNDRA);
    expect(classifyCellBiome(0, 0.25, 0.82, 0.12)).toBe(BIOME_IDS.DESERT);
    expect(classifyCellBiome(0, 0.25, 0.82, 0.85)).toBe(BIOME_IDS.TROPICAL_FOREST);
    expect(classifyCellBiome(0, 0.25, 0.52, 0.62)).toBe(BIOME_IDS.TEMPERATE_FOREST);
    expect(classifyCellBiome(0, 0.25, 0.52, 0.36)).toBe(BIOME_IDS.GRASSLAND);
  });
});

describe('basic inland lakes hydrology', () => {
  it('fills moist interior depressions without flooding ocean cells', () => {
    const res = 32;
    const hm = new Heightmap(res);
    const waterMask = new Uint8Array(res * res);
    const moisture = new Float32Array(res * res).fill(0.8);

    // Outer ocean rim + interior plateau at 0.64 with a central crater basin dropping to 0.50
    for (let y = 0; y < res; y += 1) {
      for (let x = 0; x < res; x += 1) {
        if (x <= 1 || y <= 1 || x >= res - 2 || y >= res - 2) {
          waterMask[y * res + x] = 1;
          hm.set(x, y, 0.2);
          continue;
        }
        const d = Math.hypot(x - 16, y - 16);
        const h = d < 5 ? 0.5 + (d / 5) * 0.08 : 0.64;
        hm.set(x, y, h);
      }
    }

    const coastDist = computeCoastDistanceField(res, waterMask);
    const filled = applyBasicInlandLakes(
      hm,
      waterMask,
      moisture,
      coastDist,
      0.35,
      0.6,
      new SeededRandom('LAKE-TEST')
    );
    expect(filled).toBeGreaterThan(5);
    expect(waterMask.filter((v) => v === 3).length).toBeGreaterThan(5);
  });
});
