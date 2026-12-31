import { ENGINE_VERSION, type GeneratedWorldData, type WorldConfig } from '@terra/world-config';
import { sanitizeFilename, triggerBlobDownload } from './exporters';

/**
 * Generates a standard Wavefront .obj 3D mesh string from a heightmap.
 * Pure string encoder (zero DOM or Three.js dependencies) — directly importable
 * into Blender, Unreal Engine, Unity, or Houdini.
 */
export function buildTerrainObjString(
  data: GeneratedWorldData,
  config: WorldConfig,
  worldName: string
): string {
  const res = data.resolution;
  const worldSpan = 100; // Clean 100x100 meter studio mesh unit span
  const halfSpan = worldSpan * 0.5;
  const verticalScale = Math.max(8, Math.min(35, (config.terrain.elevationScale / 1450) * 18));
  const invResMinus1 = 1 / (res - 1);

  const lines: string[] = [
    `# TERRA Procedural World Mesh`,
    `# World: ${worldName}`,
    `# Seed: ${config.general.seed}`,
    `# Engine: v${ENGINE_VERSION}`,
    `# Resolution: ${res}x${res}`,
    `o ${sanitizeFilename(worldName)}`,
  ];

  // Vertices
  for (let y = 0; y < res; y += 1) {
    const v = y * invResMinus1;
    const wz = (v - 0.5) * worldSpan;
    const row = y * res;
    for (let x = 0; x < res; x += 1) {
      const u = x * invResMinus1;
      const wx = u * worldSpan - halfSpan;
      const wy = (data.heightmap[row + x] ?? 0) * verticalScale;
      lines.push(`v ${wx.toFixed(4)} ${wy.toFixed(4)} ${wz.toFixed(4)}`);
    }
  }

  // Texture UVs
  for (let y = 0; y < res; y += 1) {
    const v = (1 - y * invResMinus1).toFixed(5);
    for (let x = 0; x < res; x += 1) {
      const u = (x * invResMinus1).toFixed(5);
      lines.push(`vt ${u} ${v}`);
    }
  }

  // Indexed triangle faces (1-based OBJ indices)
  for (let y = 0; y < res - 1; y += 1) {
    const row = y * res + 1;
    const nextRow = (y + 1) * res + 1;
    for (let x = 0; x < res - 1; x += 1) {
      const a = row + x;
      const b = a + 1;
      const c = nextRow + x;
      const d = c + 1;
      lines.push(`f ${a}/${a} ${c}/${c} ${b}/${b}`);
      lines.push(`f ${b}/${b} ${c}/${c} ${d}/${d}`);
    }
  }

  return `${lines.join('\n')}\n`;
}

export function exportTerrainObj(
  data: GeneratedWorldData,
  config: WorldConfig,
  worldName: string
): void {
  const objText = buildTerrainObjString(data, config, worldName);
  const blob = new Blob([objText], { type: 'text/plain;charset=utf-8' });
  triggerBlobDownload(blob, `${sanitizeFilename(worldName)}-terrain-${data.resolution}.obj`);
}
