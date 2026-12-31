'use client';

import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { SeededRandom } from '@terra/core';
import { TERRAIN_WORLD_SPAN } from '@terra/renderer';

interface AtmosphericCloudsProps {
  seed: string;
  sunElevation: number;
}

interface CloudPuff {
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
  speed: number;
}

const CLOUD_GROUPS = 14;
const PUFFS_PER_GROUP = 5;
const TOTAL_PUFFS = CLOUD_GROUPS * PUFFS_PER_GROUP;

/**
 * High-altitude translucent GPU-instanced cloud clusters that drift gently
 * above the landmass and shift tint warmly during golden-hour sun angles.
 */
export function AtmosphericClouds({ seed, sunElevation }: AtmosphericCloudsProps) {
  const meshRef = useRef<THREE.InstancedMesh | null>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);

  const prefersReducedMotion = useMemo(
    () =>
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    []
  );

  const geometry = useMemo(() => new THREE.IcosahedronGeometry(0.45, 1), []);
  const material = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: new THREE.Color('#f5efc6'),
        transparent: true,
        opacity: 0.24,
        roughness: 1.0,
        metalness: 0.0,
        depthWrite: false,
      }),
    []
  );

  useEffect(() => {
    return () => {
      geometry.dispose();
      material.dispose();
    };
  }, [geometry, material]);

  // Tint clouds warmer at low golden-hour sun elevation, cooler cream/cerulean at midday
  useEffect(() => {
    const golden = Math.max(0, Math.min(1, (26 - sunElevation) / 18));
    const middayColor = new THREE.Color('#eef2f6');
    const goldenColor = new THREE.Color('#f5d7b0');
    material.color.copy(middayColor).lerp(goldenColor, golden);
    material.opacity = 0.2 + (1 - golden) * 0.08;
  }, [material, sunElevation]);

  const puffs = useMemo<CloudPuff[]>(() => {
    const rng = new SeededRandom(`${seed}::clouds`);
    const list: CloudPuff[] = [];
    const span = TERRAIN_WORLD_SPAN * 0.56;

    for (let g = 0; g < CLOUD_GROUPS; g += 1) {
      const gx = rng.range(-span, span);
      const gz = rng.range(-span, span);
      const gy = rng.range(3.75, 4.65);
      const speed = rng.range(0.06, 0.14);

      for (let p = 0; p < PUFFS_PER_GROUP; p += 1) {
        list.push({
          x: gx + rng.range(-0.85, 0.85),
          y: gy + rng.range(-0.1, 0.14),
          z: gz + rng.range(-0.65, 0.65),
          sx: rng.range(1.0, 2.2),
          sy: rng.range(0.28, 0.52),
          sz: rng.range(0.85, 1.75),
          speed,
        });
      }
    }
    return list;
  }, [seed]);

  // Initial static placement (also ensures reduced-motion users see clouds cleanly)
  useEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    for (let i = 0; i < puffs.length; i += 1) {
      const puff = puffs[i]!;
      dummy.position.set(puff.x, puff.y, puff.z);
      dummy.scale.set(puff.sx, puff.sy, puff.sz);
      dummy.rotation.set(0, i * 0.4, 0);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }, [puffs, dummy]);

  useFrame(({ clock }) => {
    if (prefersReducedMotion || !meshRef.current) return;
    const t = clock.getElapsedTime();
    const wrapHalf = TERRAIN_WORLD_SPAN * 0.62;
    const wrapSpan = wrapHalf * 2;

    for (let i = 0; i < puffs.length; i += 1) {
      const puff = puffs[i]!;
      let wx = puff.x + t * puff.speed;
      wx = ((((wx + wrapHalf) % wrapSpan) + wrapSpan) % wrapSpan) - wrapHalf;
      dummy.position.set(wx, puff.y, puff.z);
      dummy.scale.set(puff.sx, puff.sy, puff.sz);
      dummy.rotation.set(0, i * 0.4, 0);
      dummy.updateMatrix();
      meshRef.current.setMatrixAt(i, dummy.matrix);
    }
    meshRef.current.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh
      ref={meshRef}
      args={[geometry, material, TOTAL_PUFFS]}
      frustumCulled={false}
    />
  );
}
