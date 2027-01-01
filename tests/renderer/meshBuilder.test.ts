import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { generateWorld } from '@terra/core';
import {
  buildShorelineHeightTexture,
  buildTerrainGeometry,
  buildTerrainSurfaceTextures,
  createTerrainMicroGrainTexture,
  getVerticalScale,
  raycastTerrainHeightmap,
  recolorTerrainGeometry,
} from '@terra/renderer';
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

  it('builds downsampled viewport meshes paired with full-res DataTextures and accurate analytical raycasting', () => {
    const config = {
      ...DEFAULT_WORLD_CONFIG,
      general: { ...DEFAULT_WORLD_CONFIG.general, resolution: 256 as const },
    };
    const { data } = generateWorld(config);
    const geometry = buildTerrainGeometry(data, config, 128);
    const textures = buildTerrainSurfaceTextures(data, config);

    expect(geometry.getAttribute('position').count).toBe(128 * 128);
    expect(textures.resolution).toBe(256);
    expect(textures.colorPixels.length).toBe(256 * 256 * 4);
    expect(textures.normalPixels.length).toBe(256 * 256 * 4);

    // Verify analytical raycast hits center terrain surface accurately
    const mesh = new THREE.Mesh(geometry);
    mesh.updateMatrixWorld();
    const raycaster = new THREE.Raycaster(
      new THREE.Vector3(0, 10, 0),
      new THREE.Vector3(0, -1, 0)
    );
    const hits: THREE.Intersection[] = [];
    const verticalScale = getVerticalScale(config.terrain.elevationScale);
    raycastTerrainHeightmap(mesh, raycaster, hits, data.heightmap, data.resolution, verticalScale);

    expect(hits.length).toBe(1);
    const centerIdx = 128 * 256 + 128;
    const expectedY = (data.heightmap[centerIdx] ?? 0) * verticalScale;
    expect(hits[0]!.point.y).toBeCloseTo(expectedY, 1);

    const shoreTex = buildShorelineHeightTexture(data);
    const grainTex = createTerrainMicroGrainTexture();
    expect(shoreTex.image.width).toBe(256);
    expect(grainTex.image.width).toBe(256);

    shoreTex.dispose();
    grainTex.dispose();
    geometry.dispose();
    textures.dispose();
  });
});
