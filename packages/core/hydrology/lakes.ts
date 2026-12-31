import { createSimplexNoise2D } from '../noise';
import type { SeededRandom } from '../random';
import type { Heightmap } from '../terrain/heightmap';

/**
 * Reliably sculpts natural, domain-warped inland lakes nestled inside genuine
 * interior valleys and lowland basins without ever creating circular cutouts
 * or protruding above surrounding land.
 */
export function applyBasicInlandLakes(
  heightmap: Heightmap,
  waterMask: Uint8Array,
  moistureMap: Float32Array,
  coastDistance: Float32Array,
  seaLevel: number,
  lakeFrequency: number,
  rng: SeededRandom
): number {
  const freq = Math.max(0, Math.min(1, lakeFrequency));
  if (freq <= 0.02) return 0;

  const res = heightmap.resolution;
  const targetLakes = Math.max(1, Math.round(freq * 6));
  const heights = heightmap.data;

  // Score interior valley/basin pockets (lower than local neighbors, safely inland from coast)
  const stride = Math.max(3, Math.floor(res / 36));
  const candidates: { x: number; y: number; h: number; score: number }[] = [];

  for (let y = stride * 2; y < res - stride * 2; y += stride) {
    for (let x = stride * 2; x < res - stride * 2; x += stride) {
      const idx = y * res + x;
      if ((waterMask[idx] ?? 0) !== 0) continue;
      const dist = coastDistance[idx] ?? 0;
      if (dist < 0.16) continue; // keep inland lakes cleanly away from ocean shore

      const h = heights[idx] ?? 0;
      const aboveSea = h - seaLevel;
      if (aboveSea < 0.035 || aboveSea > 0.44) continue;

      const ringAvg =
        (heightmap.get(x - stride, y) +
          heightmap.get(x + stride, y) +
          heightmap.get(x, y - stride) +
          heightmap.get(x, y + stride)) *
        0.25;

      // Positive basinCurvature means a valley/depression; mildly negative means gentle saddle
      const basinCurvature = ringAvg - h;
      const moist = moistureMap[idx] ?? 0.5;
      const score = basinCurvature * 8.0 + moist * 0.45 + dist * 0.4 - aboveSea * 0.35;
      candidates.push({ x, y, h, score });
    }
  }

  if (candidates.length === 0) return 0;
  candidates.sort((a, b) => b.score - a.score);

  const shapeNoise = createSimplexNoise2D(rng.nextUint32());
  const minSpacing = res * Math.max(0.12, 0.22 - freq * 0.08);
  const chosen: { x: number; y: number }[] = [];
  let totalLakeCells = 0;

  for (const cand of candidates) {
    if (chosen.length >= targetLakes) break;
    if (chosen.some((c) => Math.hypot(c.x - cand.x, c.y - cand.y) < minSpacing)) continue;

    // Organic irregular lake footprint sized proportionally to resolution & lakeFrequency
    const baseRadius = Math.max(2.5, res * rng.range(0.024, 0.042) * (0.75 + freq * 0.5));
    const stretchX = rng.range(0.7, 1.45);
    const stretchY = rng.range(0.7, 1.45);
    const angle = rng.range(0, Math.PI);
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);
    const scanR = Math.ceil(baseRadius * 1.9);

    // First verify the organic footprint stays completely inland and find lowest rim elevation
    const coreCells: number[] = [];
    const bankCells: { idx: number; t: number }[] = [];
    let minRimElev = Infinity;
    let touchesOcean = false;

    for (let oy = -scanR; oy <= scanR; oy += 1) {
      const py = cand.y + oy;
      if (py <= 2 || py >= res - 3) {
        touchesOcean = true;
        break;
      }
      for (let ox = -scanR; ox <= scanR; ox += 1) {
        const px = cand.x + ox;
        if (px <= 2 || px >= res - 3) {
          touchesOcean = true;
          break;
        }
        const rx = (ox * cosA + oy * sinA) / stretchX;
        const ry = (-ox * sinA + oy * cosA) / stretchY;
        const radial = Math.hypot(rx, ry) / baseRadius;
        const warp = shapeNoise(px * 0.14 + cand.x, py * 0.14 + cand.y) * 0.38;
        const d = radial + warp;

        const idx = py * res + px;
        const wm = waterMask[idx] ?? 0;

        if (d < 1.35 && (wm === 1 || wm === 2)) {
          touchesOcean = true;
          break;
        }

        if (d < 0.92) {
          coreCells.push(idx);
        } else if (d < 1.35) {
          const h = heights[idx] ?? cand.h;
          if (h < minRimElev) minRimElev = h;
          bankCells.push({ idx, t: (d - 0.92) / 0.43 });
        }
      }
      if (touchesOcean) break;
    }

    if (touchesOcean || coreCells.length < 6 || !Number.isFinite(minRimElev)) {
      continue;
    }

    // Set flat lake surface strictly BELOW its lowest bank rim so it sits naturally recessed in the valley!
    const lakeSurface = Math.max(seaLevel + 0.008, Math.min(cand.h, minRimElev) - 0.012);

    for (const idx of coreCells) {
      waterMask[idx] = 3;
      heights[idx] = lakeSurface;
    }

    // Gently grade surrounding shoreline banks down to the lake surface
    for (const { idx, t } of bankCells) {
      if (waterMask[idx] === 3) continue;
      const cur = heights[idx] ?? lakeSurface;
      const smoothT = t * t * (3 - 2 * t);
      heights[idx] = lakeSurface + (cur - lakeSurface) * smoothT;
    }

    totalLakeCells += coreCells.length;
    chosen.push({ x: cand.x, y: cand.y });
  }

  return totalLakeCells;
}
