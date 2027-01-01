'use client';

import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { SeededRandom } from '@terra/core';
import type { StudioBackdrop, WeatherMode } from '@terra/world-config';

interface WeatherParticlesProps {
  mode: WeatherMode;
  backdrop: StudioBackdrop;
  seed: string;
}

const RAIN_COUNT = 1800;
const SNOW_COUNT = 1500;
const VOLUME_HALF_XZ = 9.8;
const VOLUME_MIN_Y = -0.35;
const VOLUME_MAX_Y = 7.8;
const VOLUME_HEIGHT = VOLUME_MAX_Y - VOLUME_MIN_Y;

function createSnowflakeTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const size = 32;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const half = size / 2;
  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0, 'rgba(255, 255, 255, 1.0)');
  grad.addColorStop(0.45, 'rgba(255, 255, 255, 0.78)');
  grad.addColorStop(0.8, 'rgba(255, 255, 255, 0.18)');
  grad.addColorStop(1, 'rgba(255, 255, 255, 0.0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  return texture;
}

function RainStreaks({ backdrop, seed }: { backdrop: StudioBackdrop; seed: string }) {
  const geomRef = useRef<THREE.BufferGeometry | null>(null);

  const prefersReducedMotion = useMemo(
    () =>
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    []
  );

  const state = useMemo(() => {
    const rng = new SeededRandom(`${seed}::weather-rain`);
    const positions = new Float32Array(RAIN_COUNT * 2 * 3);
    const baseX = new Float32Array(RAIN_COUNT);
    const baseY = new Float32Array(RAIN_COUNT);
    const baseZ = new Float32Array(RAIN_COUNT);
    const speeds = new Float32Array(RAIN_COUNT);
    const lengths = new Float32Array(RAIN_COUNT);

    const windSlantX = -0.065;
    const windSlantZ = -0.028;

    for (let i = 0; i < RAIN_COUNT; i += 1) {
      const x = rng.range(-VOLUME_HALF_XZ, VOLUME_HALF_XZ);
      const y = rng.range(VOLUME_MIN_Y, VOLUME_MAX_Y);
      const z = rng.range(-VOLUME_HALF_XZ, VOLUME_HALF_XZ);
      const len = rng.range(0.24, 0.42);

      baseX[i] = x;
      baseY[i] = y;
      baseZ[i] = z;
      speeds[i] = rng.range(8.0, 12.2);
      lengths[i] = len;

      const idx = i * 6;
      positions[idx] = x;
      positions[idx + 1] = y;
      positions[idx + 2] = z;
      positions[idx + 3] = x + windSlantX;
      positions[idx + 4] = y + len;
      positions[idx + 5] = z + windSlantZ;
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));

    return { geometry, positions, baseX, baseY, baseZ, speeds, lengths };
  }, [seed]);

  const material = useMemo(() => {
    const color =
      backdrop === 'nocturne'
        ? '#bfd5ea'
        : backdrop === 'parchment'
          ? '#65737f'
          : '#56748e';
    const opacity = backdrop === 'nocturne' ? 0.48 : backdrop === 'parchment' ? 0.36 : 0.4;

    return new THREE.LineBasicMaterial({
      color,
      transparent: true,
      opacity,
      depthWrite: false,
    });
  }, [backdrop]);

  useEffect(() => {
    geomRef.current = state.geometry;
    return () => {
      state.geometry.dispose();
    };
  }, [state]);

  useEffect(() => {
    return () => {
      material.dispose();
    };
  }, [material]);

  useFrame((_, delta) => {
    if (prefersReducedMotion || !geomRef.current) return;
    const dt = Math.min(delta, 0.05);
    const { positions, baseX, baseY, baseZ, speeds, lengths } = state;
    const windDriftX = 1.45 * dt;
    const windDriftZ = 0.62 * dt;
    const windSlantX = -0.065;
    const windSlantZ = -0.028;
    const span = VOLUME_HALF_XZ * 2;

    for (let i = 0; i < RAIN_COUNT; i += 1) {
      let x = (baseX[i] ?? 0) + windDriftX;
      let y = (baseY[i] ?? 0) - (speeds[i] ?? 9.5) * dt;
      let z = (baseZ[i] ?? 0) + windDriftZ;

      if (y < VOLUME_MIN_Y) y += VOLUME_HEIGHT;
      if (x > VOLUME_HALF_XZ) x -= span;
      if (z > VOLUME_HALF_XZ) z -= span;

      baseX[i] = x;
      baseY[i] = y;
      baseZ[i] = z;

      const len = lengths[i] ?? 0.3;
      const idx = i * 6;
      positions[idx] = x;
      positions[idx + 1] = y;
      positions[idx + 2] = z;
      positions[idx + 3] = x + windSlantX;
      positions[idx + 4] = y + len;
      positions[idx + 5] = z + windSlantZ;
    }

    const posAttr = geomRef.current.getAttribute('position') as THREE.BufferAttribute;
    posAttr.needsUpdate = true;
  });

  return <lineSegments geometry={state.geometry} material={material} frustumCulled={false} />;
}

function SnowFlakes({ backdrop, seed }: { backdrop: StudioBackdrop; seed: string }) {
  const geomRef = useRef<THREE.BufferGeometry | null>(null);

  const prefersReducedMotion = useMemo(
    () =>
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    []
  );

  const sprite = useMemo(() => createSnowflakeTexture(), []);

  useEffect(() => {
    return () => {
      sprite?.dispose();
    };
  }, [sprite]);

  const state = useMemo(() => {
    const rng = new SeededRandom(`${seed}::weather-snow`);
    const positions = new Float32Array(SNOW_COUNT * 3);
    const originX = new Float32Array(SNOW_COUNT);
    const baseY = new Float32Array(SNOW_COUNT);
    const originZ = new Float32Array(SNOW_COUNT);
    const speeds = new Float32Array(SNOW_COUNT);
    const swayPhase = new Float32Array(SNOW_COUNT);
    const swayFreq = new Float32Array(SNOW_COUNT);
    const swayAmp = new Float32Array(SNOW_COUNT);

    for (let i = 0; i < SNOW_COUNT; i += 1) {
      const x = rng.range(-VOLUME_HALF_XZ, VOLUME_HALF_XZ);
      const y = rng.range(VOLUME_MIN_Y, VOLUME_MAX_Y);
      const z = rng.range(-VOLUME_HALF_XZ, VOLUME_HALF_XZ);

      originX[i] = x;
      baseY[i] = y;
      originZ[i] = z;
      speeds[i] = rng.range(0.55, 1.2);
      swayPhase[i] = rng.range(0, Math.PI * 2);
      swayFreq[i] = rng.range(0.7, 1.6);
      swayAmp[i] = rng.range(0.16, 0.42);

      const idx = i * 3;
      positions[idx] = x;
      positions[idx + 1] = y;
      positions[idx + 2] = z;
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));

    return { geometry, positions, originX, baseY, originZ, speeds, swayPhase, swayFreq, swayAmp };
  }, [seed]);

  const material = useMemo(() => {
    const color =
      backdrop === 'nocturne'
        ? '#f5efc6'
        : backdrop === 'parchment'
          ? '#ffffff'
          : '#f8f8f2';
    const opacity = backdrop === 'nocturne' ? 0.84 : 0.88;

    return new THREE.PointsMaterial({
      color,
      map: sprite ?? undefined,
      size: 0.135,
      sizeAttenuation: true,
      transparent: true,
      opacity,
      depthWrite: false,
      alphaTest: 0.02,
    });
  }, [backdrop, sprite]);

  useEffect(() => {
    geomRef.current = state.geometry;
    return () => {
      state.geometry.dispose();
    };
  }, [state]);

  useEffect(() => {
    return () => {
      material.dispose();
    };
  }, [material]);

  useFrame(({ clock }, delta) => {
    if (prefersReducedMotion || !geomRef.current) return;
    const dt = Math.min(delta, 0.05);
    const t = clock.getElapsedTime();
    const { positions, originX, baseY, originZ, speeds, swayPhase, swayFreq, swayAmp } = state;
    const span = VOLUME_HALF_XZ * 2;

    for (let i = 0; i < SNOW_COUNT; i += 1) {
      let ox = (originX[i] ?? 0) + 0.14 * dt;
      let y = (baseY[i] ?? 0) - (speeds[i] ?? 0.8) * dt;
      const oz = originZ[i] ?? 0;

      if (y < VOLUME_MIN_Y) y += VOLUME_HEIGHT;
      if (ox > VOLUME_HALF_XZ) ox -= span;

      originX[i] = ox;
      baseY[i] = y;

      const phase = swayPhase[i] ?? 0;
      const freq = swayFreq[i] ?? 1.0;
      const amp = swayAmp[i] ?? 0.25;

      const idx = i * 3;
      positions[idx] = ox + Math.sin(t * freq + phase) * amp;
      positions[idx + 1] = y;
      positions[idx + 2] = oz + Math.cos(t * freq * 0.8 + phase) * (amp * 0.75);
    }

    const posAttr = geomRef.current.getAttribute('position') as THREE.BufferAttribute;
    posAttr.needsUpdate = true;
  });

  return <points geometry={state.geometry} material={material} frustumCulled={false} />;
}

/**
 * GPU-efficient deterministic precipitation overlay (rain streaks & drifting snowflakes)
 * that adapts its luminous tone to the active Terra Pantone backdrop.
 */
export function WeatherParticles({ mode, backdrop, seed }: WeatherParticlesProps) {
  if (mode === 'clear') return null;
  if (mode === 'rain') return <RainStreaks backdrop={backdrop} seed={seed} />;
  return <SnowFlakes backdrop={backdrop} seed={seed} />;
}
