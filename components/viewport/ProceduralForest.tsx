'use client';

import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { BIOME_IDS, SeededRandom } from '@terra/core';
import { TERRAIN_WORLD_SPAN, getVerticalScale } from '@terra/renderer';
import type { GeneratedWorldData, WorldConfig } from '@terra/world-config';

interface ProceduralForestProps {
  worldData: GeneratedWorldData;
  config: WorldConfig;
  foliagePaint?: Int8Array | null;
  sculptRevision?: number;
}

const MAX_TREES = 2400;

/**
 * Deterministic GPU-instanced procedural forest canopy rendered in a single draw call.
 * Syncs live with sculpted height changes and manual foliage / clear-foliage brush strokes.
 */
export function ProceduralForest({
  worldData,
  config,
  foliagePaint = null,
  sculptRevision = 0,
}: ProceduralForestProps) {
  const meshRef = useRef<THREE.InstancedMesh | null>(null);

  const geometry = useMemo(() => {
    const geo = new THREE.ConeGeometry(0.055, 0.17, 5);
    geo.translate(0, 0.075, 0);
    return geo;
  }, []);

  const material = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        roughness: 0.92,
        metalness: 0.02,
      }),
    []
  );

  useEffect(() => {
    return () => {
      geometry.dispose();
      material.dispose();
    };
  }, [geometry, material]);

  const placement = useMemo(() => {
    // Depend explicitly on sculptRevision so trees immediately update height & painted groves
    void sculptRevision;

    const res = worldData.resolution;
    const rng = new SeededRandom(`${config.general.seed}::forest`);
    const verticalScale = getVerticalScale(config.terrain.elevationScale);
    const seaLevel = config.water.seaLevel;
    const halfSpan = TERRAIN_WORLD_SPAN * 0.5;
    const invResMinus1 = 1 / (res - 1);
    const step = Math.max(1, Math.floor(res / 96));

    const transforms: {
      x: number;
      y: number;
      z: number;
      scale: number;
      rotY: number;
      color: number;
    }[] = [];

    const isMineral = config.rendering.terrainMaterialStyle === 'mineral';
    const temperateColors = isMineral
      ? [0x3d2a23, 0x4a2e27, 0x5c3c31]
      : [0x263f28, 0x2f4d2e, 0x385734];
    const tropicalColors = isMineral
      ? [0x4d0e12, 0x4a2e27, 0x5c3a2d]
      : [0x1b3d28, 0x234c31, 0x2c5c39];
    const groveColors = isMineral ? [0x593d33, 0x694c3f] : [0x3f5933, 0x4a663b];

    const hasAlignedPaint = foliagePaint && foliagePaint.length === res * res;

    for (let y = 2; y < res - 2 && transforms.length < MAX_TREES; y += step) {
      for (let x = 2; x < res - 2 && transforms.length < MAX_TREES; x += step) {
        const idx = y * res + x;
        const h = worldData.heightmap[idx] ?? 0;
        if (h <= seaLevel + 0.022) continue;
        if ((worldData.waterMask[idx] ?? 0) > 0) continue;

        const painted = hasAlignedPaint ? (foliagePaint[idx] ?? 0) : 0;
        if (painted === -1) continue; // explicitly cleared by clear-foliage brush

        const biome = worldData.biomeMap[idx] ?? 0;
        const moist = worldData.moistureMap[idx] ?? 0.5;
        const aboveSea = (h - seaLevel) / Math.max(0.01, 1 - seaLevel);

        let chance = 0;
        let palette = temperateColors;
        let maxSlope = 1.3;

        if (painted === 1) {
          // User explicitly painted foliage here — grow lush canopy reliably!
          chance = 0.86;
          palette = moist > 0.6 ? tropicalColors : temperateColors;
          maxSlope = 1.85;
        } else if (biome === BIOME_IDS.TEMPERATE_FOREST) {
          chance = 0.55;
          palette = temperateColors;
        } else if (biome === BIOME_IDS.TROPICAL_FOREST) {
          chance = 0.68;
          palette = tropicalColors;
        } else if (biome === BIOME_IDS.GRASSLAND) {
          chance = 0.09;
          palette = groveColors;
        } else if (biome === BIOME_IDS.MOUNTAIN && moist > 0.45 && aboveSea < 0.66) {
          // Keep alpine tree-line forests anchored gently when user raises forested hills
          chance = 0.28;
          palette = temperateColors;
        } else {
          continue;
        }

        if (!rng.boolean(chance)) continue;

        const hL = worldData.heightmap[idx - 1] ?? h;
        const hR = worldData.heightmap[idx + 1] ?? h;
        const hD = worldData.heightmap[idx - res] ?? h;
        const hU = worldData.heightmap[idx + res] ?? h;
        const localSlope = Math.hypot(hR - hL, hU - hD) * res * 0.35;
        if (localSlope > maxSlope) continue;

        const jitterX = rng.range(-0.45, 0.45) * invResMinus1 * TERRAIN_WORLD_SPAN;
        const jitterZ = rng.range(-0.45, 0.45) * invResMinus1 * TERRAIN_WORLD_SPAN;
        const wx = x * invResMinus1 * TERRAIN_WORLD_SPAN - halfSpan + jitterX;
        const wz = (y * invResMinus1 - 0.5) * TERRAIN_WORLD_SPAN + jitterZ;
        const wy = h * verticalScale - 0.015;

        transforms.push({
          x: wx,
          y: wy,
          z: wz,
          scale: rng.range(0.62, 1.32),
          rotY: rng.range(0, Math.PI * 2),
          color: rng.pick(palette),
        });
      }
    }

    return transforms;
  }, [
    worldData,
    config.general.seed,
    config.terrain.elevationScale,
    config.water.seaLevel,
    config.rendering.terrainMaterialStyle,
    foliagePaint,
    sculptRevision,
  ]);

  useEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;

    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    for (let i = 0; i < placement.length; i += 1) {
      const item = placement[i]!;
      dummy.position.set(item.x, item.y, item.z);
      dummy.rotation.set(0, item.rotY, 0);
      dummy.scale.set(item.scale, item.scale * 1.15, item.scale);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);

      color.setHex(item.color);
      mesh.setColorAt(i, color);
    }

    mesh.count = placement.length;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) {
      mesh.instanceColor.needsUpdate = true;
    }
  }, [placement]);

  if (placement.length === 0) return null;

  return (
    <instancedMesh
      ref={meshRef}
      args={[geometry, material, MAX_TREES]}
      castShadow
      receiveShadow
      frustumCulled={false}
    />
  );
}
