import { describe, expect, it } from 'vitest';
import { generateWorld } from '@terra/core';
import { buildTerrainGeometry, recolorTerrainGeometry } from '@terra/renderer';
import { DEFAULT_WORLD_CONFIG, type ViewMode } from '@terra/world-config';

describe('Three.js terrain mesh builder', () => {
  it('builds indexed BufferGeometry with accurate vertex, index, normal, and color counts', () => {
    const config = {
      ...DEFAULT_WORLD_CONFIG,
      general: { ...DEFAULT_WORLD_CONFIG.general, resolution: 128 as const },
    };
    const { data } = generateWorld(config);
    const geometry = buildTerrainGeometry(data, config);

    const pos = geometry.getAttribute('position');
    const normal = geometry.getAttribute('normal');
    const color = geometry.getAttribute('color');
    const index = geometry.getIndex();

    expect(pos.count).toBe(128 * 128);
    expect(normal.count).toBe(128 * 128);
    expect(color.count).toBe(128 * 128);
    expect(index?.count).toBe(127 * 127 * 6);

    // Spot check finite vertex positions and valid unit normals
    expect(Number.isFinite(pos.getY(8000))).toBe(true);
    const nLen = Math.hypot(normal.getX(8000), normal.getY(8000), normal.getZ(8000));
    expect(nLen).toBeCloseTo(1, 3);

    // Verify in-place recoloring across all view modes
    const modes: ViewMode[] = ['elevation', 'temperature', 'moisture', 'wireframe', 'biome'];
    for (const viewMode of modes) {
      recolorTerrainGeometry(geometry, data, {
        ...config,
        rendering: { ...config.rendering, viewMode },
      });
      const updated = geometry.getAttribute('color');
      expect(updated.count).toBe(128 * 128);
      expect(Number.isFinite(updated.getX(8000))).toBe(true);
    }

    geometry.dispose();
  });
});
