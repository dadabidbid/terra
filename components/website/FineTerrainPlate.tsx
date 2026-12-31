'use client';

import { useEffect, useRef } from 'react';
import { generateWorld } from '@terra/core';
import { DEFAULT_WORLD_CONFIG, type WorldConfig } from '@terra/world-config';

export type TerrainPlateTheme = 'java-cerulean' | 'cream-sceptre' | 'cerulean-ink';

interface FineTerrainPlateProps {
  config: WorldConfig;
  theme?: TerrainPlateTheme;
  className?: string;
}

type RGB = readonly [number, number, number];

function mixRgb(a: RGB, b: RGB, t: number): RGB {
  const c = t < 0 ? 0 : t > 1 ? 1 : t;
  return [
    a[0] + (b[0] - a[0]) * c,
    a[1] + (b[1] - a[1]) * c,
    a[2] + (b[2] - a[2]) * c,
  ];
}

// Lightweight memo cache so browsing presets back-and-forth on Home/Explore is instantaneous!
const PLATE_WORLD_CACHE = new Map<
  string,
  { heightmap: Float32Array; waterMask: Uint8Array; seaLevel: number }
>();

function getPlateWorldData(config: WorldConfig) {
  const key = JSON.stringify({
    seed: config.general.seed,
    landmass: config.landmass,
    terrain: {
      mountainIntensity: config.terrain.mountainIntensity,
      roughness: config.terrain.roughness,
      noiseFrequency: config.terrain.noiseFrequency,
      valleyIntensity: config.terrain.valleyIntensity,
      erosion: config.terrain.erosion.enabled,
    },
    water: config.water,
  });

  const cached = PLATE_WORLD_CACHE.get(key);
  if (cached) return cached;

  const previewConfig: WorldConfig = {
    ...DEFAULT_WORLD_CONFIG,
    ...config,
    general: { ...config.general, resolution: 128 },
    terrain: {
      ...config.terrain,
      erosion: {
        ...config.terrain.erosion,
        enabled: true,
        iterations: 12000,
      },
    },
  };

  const { data } = generateWorld(previewConfig);
  const entry = {
    heightmap: data.heightmap,
    waterMask: data.waterMask,
    seaLevel: config.water.seaLevel,
  };
  PLATE_WORLD_CACHE.set(key, entry);
  return entry;
}

/**
 * Renders a crisp Retina directional-hillshaded editorial relief plate powered
 * directly by @terra/core's full generateWorld() engine (hierarchical islands,
 * hydraulic/thermal erosion, watershed rivers, lakes, and anti-aliased contours).
 */
export function FineTerrainPlate({
  config,
  theme = 'java-cerulean',
  className = '',
}: FineTerrainPlateProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const displayW = Math.max(320, Math.floor(canvas.clientWidth || 560));
    const displayH = Math.max(200, Math.floor(canvas.clientHeight || 360));
    const width = Math.floor(displayW * dpr);
    const height = Math.floor(displayH * dpr);

    canvas.width = width;
    canvas.height = height;

    const { heightmap: field, waterMask, seaLevel } = getPlateWorldData(config);
    const res = 128;

    const offscreen = document.createElement('canvas');
    offscreen.width = res;
    offscreen.height = res;
    const offCtx = offscreen.getContext('2d');
    if (!offCtx) return;

    const img = offCtx.createImageData(res, res);
    const data = img.data;

    // Raking upper-left studio directional key light for crisp erosion gully relief
    const lx = -0.66;
    const ly = -0.56;
    const lz = 0.5;

    const JAVA: RGB = [35, 24, 21];
    const JAVA_DEEP: RGB = [24, 16, 14];
    const SOIL: RGB = [74, 46, 39];
    const SCEPTRE: RGB = [77, 14, 18];
    const CERULEAN: RGB = [165, 188, 214];
    const CERULEAN_DEEP: RGB = [112, 142, 174];
    const CREAM: RGB = [245, 239, 198];
    const CREAM_LIGHT: RGB = [250, 246, 223];

    for (let y = 0; y < res; y += 1) {
      const yPrev = Math.max(0, y - 1);
      const yNext = Math.min(res - 1, y + 1);
      for (let x = 0; x < res; x += 1) {
        const xPrev = Math.max(0, x - 1);
        const xNext = Math.min(res - 1, x + 1);
        const idx = y * res + x;
        const e = field[idx] ?? 0;
        const wm = waterMask[idx] ?? 0;

        // Analytical finite-difference normal for crisp hillshading
        const dzdx = ((field[y * res + xNext] ?? e) - (field[y * res + xPrev] ?? e)) * 24;
        const dzdy = ((field[yNext * res + x] ?? e) - (field[yPrev * res + x] ?? e)) * 24;
        const invLen = 1 / Math.hypot(dzdx, dzdy, 1);
        const diffuse = Math.max(
          0.26,
          Math.min(1.26, (-dzdx * lx - dzdy * ly + lz) * invLen + 0.4)
        );

        let color: RGB;
        if (wm === 3) {
          // Carved river or inland lake highlight
          color =
            theme === 'cream-sceptre'
              ? CERULEAN_DEEP
              : theme === 'cerulean-ink'
                ? CREAM
                : CERULEAN;
        } else if (theme === 'cream-sceptre') {
          if (e <= seaLevel) {
            const d = e / Math.max(0.01, seaLevel);
            color = mixRgb(CREAM, CREAM_LIGHT, 1 - d * 0.65);
          } else {
            const h = (e - seaLevel) / Math.max(0.01, 1 - seaLevel);
            const base =
              h < 0.45
                ? mixRgb(CREAM, CERULEAN, (h / 0.45) * 0.72)
                : mixRgb(SOIL, SCEPTRE, (h - 0.45) / 0.55);
            color = [base[0] * diffuse, base[1] * diffuse, base[2] * diffuse];
          }
        } else if (theme === 'cerulean-ink') {
          if (e <= seaLevel) {
            const d = e / Math.max(0.01, seaLevel);
            color = mixRgb([138, 165, 196], CERULEAN, d);
          } else {
            const h = (e - seaLevel) / Math.max(0.01, 1 - seaLevel);
            const base =
              h < 0.5
                ? mixRgb(SOIL, JAVA, (h / 0.5) * 0.75)
                : mixRgb(JAVA, CREAM, ((h - 0.5) / 0.5) * 0.8);
            color = [base[0] * diffuse, base[1] * diffuse, base[2] * diffuse];
          }
        } else {
          // java-cerulean
          if (e <= seaLevel) {
            const d = e / Math.max(0.01, seaLevel);
            color = mixRgb(JAVA_DEEP, JAVA, d);
          } else {
            const h = (e - seaLevel) / Math.max(0.01, 1 - seaLevel);
            const base =
              h < 0.4
                ? mixRgb(SOIL, SCEPTRE, (h / 0.4) * 0.52)
                : h < 0.76
                  ? mixRgb(SOIL, CERULEAN, ((h - 0.4) / 0.36) * 0.74)
                  : mixRgb(CERULEAN, CREAM, (h - 0.76) / 0.24);
            color = [base[0] * diffuse, base[1] * diffuse, base[2] * diffuse];
          }
        }

        const p = idx * 4;
        data[p] = Math.max(0, Math.min(255, Math.round(color[0])));
        data[p + 1] = Math.max(0, Math.min(255, Math.round(color[1])));
        data[p + 2] = Math.max(0, Math.min(255, Math.round(color[2])));
        data[p + 3] = 255;
      }
    }

    offCtx.putImageData(img, 0, 0);

    // Center-crop square 128x128 heightmap smoothly into rectangular editorial frame
    const scale = Math.max(width / res, height / res);
    const drawW = res * scale;
    const drawH = res * scale;
    const offsetX = (width - drawW) * 0.5;
    const offsetY = (height - drawH) * 0.5;

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(offscreen, offsetX, offsetY, drawW, drawH);

    // Overlay razor-sharp Retina marching-squares coastline & elevation isolines
    const sx = drawW / (res - 1);
    const sy = drawH / (res - 1);

    const levels: { level: number; color: string; lineWidth: number }[] = [
      {
        level: seaLevel,
        color:
          theme === 'cream-sceptre'
            ? 'rgba(77, 14, 18, 0.78)'
            : theme === 'cerulean-ink'
              ? 'rgba(35, 24, 21, 0.6)'
              : 'rgba(165, 188, 214, 0.8)',
        lineWidth: 1.15 * dpr,
      },
    ];

    for (let k = 1; k <= 6; k += 1) {
      levels.push({
        level: seaLevel + ((1 - seaLevel) * k) / 7,
        color:
          theme === 'cream-sceptre'
            ? 'rgba(35, 24, 21, 0.22)'
            : theme === 'cerulean-ink'
              ? 'rgba(245, 239, 198, 0.32)'
              : 'rgba(245, 239, 198, 0.24)',
        lineWidth: 0.65 * dpr,
      });
    }

    const interp = (a: number, b: number, level: number) => {
      const denom = b - a;
      if (Math.abs(denom) < 1e-6) return 0.5;
      return Math.max(0, Math.min(1, (level - a) / denom));
    };

    for (const { level, color, lineWidth } of levels) {
      ctx.beginPath();
      ctx.strokeStyle = color;
      ctx.lineWidth = lineWidth;

      for (let y = 0; y < res - 1; y += 1) {
        const row = y * res;
        const nextRow = (y + 1) * res;
        for (let x = 0; x < res - 1; x += 1) {
          const v0 = field[row + x] ?? 0;
          const v1 = field[row + x + 1] ?? 0;
          const v2 = field[nextRow + x + 1] ?? 0;
          const v3 = field[nextRow + x] ?? 0;

          const pts: [number, number][] = [];
          if ((v0 < level) !== (v1 < level)) {
            pts.push([offsetX + (x + interp(v0, v1, level)) * sx, offsetY + y * sy]);
          }
          if ((v1 < level) !== (v2 < level)) {
            pts.push([offsetX + (x + 1) * sx, offsetY + (y + interp(v1, v2, level)) * sy]);
          }
          if ((v3 < level) !== (v2 < level)) {
            pts.push([offsetX + (x + interp(v3, v2, level)) * sx, offsetY + (y + 1) * sy]);
          }
          if ((v0 < level) !== (v3 < level)) {
            pts.push([offsetX + x * sx, offsetY + (y + interp(v0, v3, level)) * sy]);
          }

          if (pts.length >= 2) {
            ctx.moveTo(pts[0]![0], pts[0]![1]);
            ctx.lineTo(pts[1]![0], pts[1]![1]);
          }
          if (pts.length === 4) {
            ctx.moveTo(pts[2]![0], pts[2]![1]);
            ctx.lineTo(pts[3]![0], pts[3]![1]);
          }
        }
      }

      ctx.stroke();
    }
  }, [config, theme]);

  return <canvas ref={canvasRef} className={`block h-full w-full ${className}`} aria-hidden="true" />;
}
