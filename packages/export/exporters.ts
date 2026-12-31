import { BIOME_BY_ID } from '@terra/core';
import { serializeWorldConfig } from '@terra/serialization';
import type { GeneratedWorldData, WorldConfig } from '@terra/world-config';

/**
 * Pure RGBA pixel encoder for grayscale heightmap exports (testable in Node).
 */
export function buildHeightmapRgba(heightmap: Float32Array): Uint8ClampedArray {
  const rgba = new Uint8ClampedArray(heightmap.length * 4);
  for (let i = 0; i < heightmap.length; i += 1) {
    const v = Math.max(0, Math.min(1, heightmap[i] ?? 0));
    const byte = Math.round(v * 255);
    const p = i * 4;
    rgba[p] = byte;
    rgba[p + 1] = byte;
    rgba[p + 2] = byte;
    rgba[p + 3] = 255;
  }
  return rgba;
}

/**
 * Pure RGBA pixel encoder for biome map exports using the canonical BIOME_REGISTRY.
 */
export function buildBiomeRgba(biomeMap: Uint8Array): Uint8ClampedArray {
  const rgba = new Uint8ClampedArray(biomeMap.length * 4);
  for (let i = 0; i < biomeMap.length; i += 1) {
    const def = BIOME_BY_ID.get(biomeMap[i] ?? 0);
    const rgb = def?.mapColor ?? [128, 128, 128];
    const p = i * 4;
    rgba[p] = rgb[0];
    rgba[p + 1] = rgb[1];
    rgba[p + 2] = rgb[2];
    rgba[p + 3] = 255;
  }
  return rgba;
}

function rgbaToPngBlob(rgba: Uint8ClampedArray, resolution: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    if (typeof document === 'undefined') {
      reject(new Error('PNG export requires a browser canvas context.'));
      return;
    }
    const canvas = document.createElement('canvas');
    canvas.width = resolution;
    canvas.height = resolution;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      reject(new Error('Unable to acquire 2D canvas context for PNG export.'));
      return;
    }
    const img = ctx.createImageData(resolution, resolution);
    img.data.set(rgba);
    ctx.putImageData(img, 0, 0);

    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Browser failed to encode PNG blob.'));
    }, 'image/png');
  });
}

export function sanitizeFilename(name: string): string {
  const cleaned = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || 'terra-world';
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function exportHeightmapPng(
  data: GeneratedWorldData,
  worldName: string
): Promise<void> {
  const rgba = buildHeightmapRgba(data.heightmap);
  const blob = await rgbaToPngBlob(rgba, data.resolution);
  triggerBlobDownload(blob, `${sanitizeFilename(worldName)}-heightmap-${data.resolution}.png`);
}

export async function exportBiomeMapPng(
  data: GeneratedWorldData,
  worldName: string
): Promise<void> {
  const rgba = buildBiomeRgba(data.biomeMap);
  const blob = await rgbaToPngBlob(rgba, data.resolution);
  triggerBlobDownload(blob, `${sanitizeFilename(worldName)}-biomes-${data.resolution}.png`);
}

export function exportWorldConfigJson(config: WorldConfig, worldName: string): void {
  const envelope = serializeWorldConfig(config, worldName);
  const json = JSON.stringify(envelope, null, 2);
  const blob = new Blob([json], { type: 'application/json' });
  triggerBlobDownload(blob, `${sanitizeFilename(worldName)}-config.json`);
}

export function captureCanvasPngBlob(canvas: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), 'image/png');
  });
}

export async function exportViewportPreviewPng(
  canvas: HTMLCanvasElement | null,
  worldName: string
): Promise<void> {
  if (!canvas) {
    throw new Error('3D viewport canvas is not ready for preview capture.');
  }
  const blob = await captureCanvasPngBlob(canvas);
  if (!blob) {
    throw new Error('Failed to capture preview image from 3D viewport.');
  }
  triggerBlobDownload(blob, `${sanitizeFilename(worldName)}-preview.png`);
}
