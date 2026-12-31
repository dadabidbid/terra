import { describe, expect, it } from 'vitest';
import { BIOME_BY_ID, BIOME_IDS, generateWorld } from '@terra/core';
import {
  buildBiomeRgba,
  buildHeightmapRgba,
  buildTerrainObjString,
  sanitizeFilename,
} from '@terra/export';
import { DEFAULT_WORLD_CONFIG } from '@terra/world-config';

describe('export pixel encoders and filename utilities', () => {
  it('encodes normalized heightmap values into RGBA grayscale pixels', () => {
    const hm = new Float32Array([0, 0.5, 1, 1.5]);
    const rgba = buildHeightmapRgba(hm);

    expect(rgba.length).toBe(16);
    expect([rgba[0], rgba[1], rgba[2], rgba[3]]).toEqual([0, 0, 0, 255]);
    expect([rgba[4], rgba[5], rgba[6], rgba[7]]).toEqual([128, 128, 128, 255]);
    expect([rgba[8], rgba[9], rgba[10], rgba[11]]).toEqual([255, 255, 255, 255]);
    // Clamped above 1.0
    expect([rgba[12], rgba[13], rgba[14], rgba[15]]).toEqual([255, 255, 255, 255]);
  });

  it('encodes biome IDs using canonical BIOME_REGISTRY colors', () => {
    const map = new Uint8Array([BIOME_IDS.DEEP_OCEAN, BIOME_IDS.DESERT, BIOME_IDS.INLAND_LAKE]);
    const rgba = buildBiomeRgba(map);

    const ocean = BIOME_BY_ID.get(BIOME_IDS.DEEP_OCEAN)!.mapColor;
    const desert = BIOME_BY_ID.get(BIOME_IDS.DESERT)!.mapColor;
    const lake = BIOME_BY_ID.get(BIOME_IDS.INLAND_LAKE)!.mapColor;

    expect([rgba[0], rgba[1], rgba[2], rgba[3]]).toEqual([...ocean, 255]);
    expect([rgba[4], rgba[5], rgba[6], rgba[7]]).toEqual([...desert, 255]);
    expect([rgba[8], rgba[9], rgba[10], rgba[11]]).toEqual([...lake, 255]);
  });

  it('sanitizes world names into safe filenames', () => {
    expect(sanitizeFilename('Volcanic Island #1!')).toBe('volcanic-island-1');
    expect(sanitizeFilename('   ')).toBe('terra-world');
  });

  it('builds a valid Wavefront OBJ mesh with exact vertex, UV, and triangle counts', () => {
    const cfg = {
      ...DEFAULT_WORLD_CONFIG,
      general: { ...DEFAULT_WORLD_CONFIG.general, resolution: 128 as const },
      terrain: {
        ...DEFAULT_WORLD_CONFIG.terrain,
        erosion: { ...DEFAULT_WORLD_CONFIG.terrain.erosion, enabled: false },
      },
    };
    const { data } = generateWorld(cfg);
    const obj = buildTerrainObjString(data, cfg, 'Alpine Study');
    const lines = obj.trim().split('\n');

    const vCount = lines.filter((l) => l.startsWith('v ')).length;
    const vtCount = lines.filter((l) => l.startsWith('vt ')).length;
    const fCount = lines.filter((l) => l.startsWith('f ')).length;

    expect(obj).toContain('# World: Alpine Study');
    expect(vCount).toBe(128 * 128);
    expect(vtCount).toBe(128 * 128);
    expect(fCount).toBe(127 * 127 * 2);
  });
});
