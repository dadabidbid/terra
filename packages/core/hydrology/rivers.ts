import type { Heightmap } from '../terrain/heightmap';

const DX = [1, 1, 0, -1, -1, -1, 0, 1] as const;
const DY = [0, 1, 1, 1, 0, -1, -1, -1] as const;

export interface RiverNetworkResult {
  riverCount: number;
  riverCells: number;
}

/**
 * Deterministic watershed-to-sea river network generator with pit-breaching.
 *
 * Traces continuous downhill rivers from well-spaced highland headwater springs
 * all the way to the ocean (or joining an existing river/lake), breaching small
 * erosion depressions so `riverIntensity` reliably produces natural meandering
 * rivers on every seed and island configuration.
 */
export function generateFlowRivers(
  heightmap: Heightmap,
  waterMask: Uint8Array,
  moistureMap: Float32Array,
  coastDistance: Float32Array,
  seaLevel: number,
  riverIntensity: number
): RiverNetworkResult {
  const res = heightmap.resolution;
  const intensity = Math.max(0, Math.min(1, riverIntensity));
  if (intensity <= 0.02 || res < 16) {
    return { riverCount: 0, riverCells: 0 };
  }

  const heights = heightmap.data;
  const targetRivers = Math.max(1, Math.round(intensity * 7));

  // 1. Find well-spaced highland headwater candidates on inland terrain
  const stride = Math.max(3, Math.floor(res / 40));
  const candidates: { x: number; y: number; score: number }[] = [];

  for (let y = stride; y < res - stride; y += stride) {
    for (let x = stride; x < res - stride; x += stride) {
      const idx = y * res + x;
      if ((waterMask[idx] ?? 0) !== 0) continue;
      const h = heights[idx] ?? 0;
      const aboveSea = h - seaLevel;
      const dist = coastDistance[idx] ?? 0;
      // Headwaters start inland above low beaches
      if (aboveSea < 0.05 || dist < 0.14) continue;

      const moist = moistureMap[idx] ?? 0.5;
      // Favor elevated, inland, moist watersheds
      const score = aboveSea * 1.45 + dist * 0.9 + moist * 0.35;
      candidates.push({ x, y, score });
    }
  }

  if (candidates.length === 0) {
    return { riverCount: 0, riverCells: 0 };
  }

  candidates.sort((a, b) => b.score - a.score);

  const minSpringSpacing = res * Math.max(0.11, 0.24 - intensity * 0.1);
  const springs: { x: number; y: number }[] = [];

  for (const cand of candidates) {
    if (springs.length >= targetRivers) break;
    if (springs.some((s) => Math.hypot(s.x - cand.x, s.y - cand.y) < minSpringSpacing)) {
      continue;
    }
    springs.push({ x: cand.x, y: cand.y });
  }

  // 2. Trace each river continuously downhill toward the coast with pit-breaching
  let riverCount = 0;
  let riverCells = 0;
  const maxSteps = res * 3;
  // Single reusable visited buffer across all springs (avoids 7x 1MB allocations at 1024²)
  const visited = new Uint16Array(res * res);
  let visitStamp = 0;

  for (const spring of springs) {
    visitStamp += 1;
    const path: number[] = [];

    let cx = spring.x;
    let cy = spring.y;
    let reachedWater = false;

    for (let step = 0; step < maxSteps; step += 1) {
      const idx = cy * res + cx;
      if (visited[idx] === visitStamp) break;
      visited[idx] = visitStamp;
      path.push(idx);

      const wm = waterMask[idx] ?? 0;
      if (wm === 1 || wm === 2 || (step > 4 && wm === 3)) {
        reachedWater = true;
        break;
      }

      const curH = heights[idx] ?? 0;
      const curCoast = coastDistance[idx] ?? 1;

      // Pick best unvisited neighbor: prioritize steepest downhill, with a subtle coast-gradient tiebreaker
      // so tiny local erosion pits never trap or kill the river!
      let bestScore = Infinity;
      let nextX = -1;
      let nextY = -1;

      for (let d = 0; d < 8; d += 1) {
        const nx = cx + DX[d]!;
        const ny = cy + DY[d]!;
        if (nx <= 1 || nx >= res - 2 || ny <= 1 || ny >= res - 2) continue;
        const nIdx = ny * res + nx;
        if (visited[nIdx] === visitStamp) continue;

        const nh = heights[nIdx] ?? curH;
        const nCoast = coastDistance[nIdx] ?? curCoast;
        // Blend true elevation descent with coastal drainage gradient so rivers smoothly breach tiny pits
        const score = nh + (nCoast - curCoast) * 0.085;
        if (score < bestScore) {
          bestScore = score;
          nextX = nx;
          nextY = ny;
        }
      }

      if (nextX < 0) break;
      cx = nextX;
      cy = nextY;
    }

    if (path.length < 6 || !reachedWater) continue;
    riverCount += 1;

    // 3. Enforce monotonic downhill riverbed elevation and widen naturally toward the mouth
    let runningElev = heights[path[0]!] ?? seaLevel + 0.05;

    for (let p = 0; p < path.length; p += 1) {
      const idx = path[p]!;
      const progress = p / Math.max(1, path.length - 1);
      const origH = heights[idx] ?? runningElev;
      runningElev = Math.min(runningElev, origH);

      // Carve channel cleanly below immediate riverbanks so it's visibly recessed in 3D
      const carve = 0.012 + progress * (0.012 + intensity * 0.01);
      const bedElev = Math.max(seaLevel - 0.014, runningElev - carve);

      // River radius grows from 0 (1-cell stream) at headwaters to 1–2 cells in lower valley
      const channelRadius =
        progress < 0.35 ? 0 : progress < 0.78 || intensity < 0.5 ? 1 : 2;
      const px = idx % res;
      const py = Math.floor(idx / res);

      for (let oy = -channelRadius; oy <= channelRadius; oy += 1) {
        for (let ox = -channelRadius; ox <= channelRadius; ox += 1) {
          const d = Math.hypot(ox, oy);
          if (d > channelRadius + 0.35) continue;
          const bx = px + ox;
          const by = py + oy;
          if (bx <= 1 || bx >= res - 2 || by <= 1 || by >= res - 2) continue;
          const bIdx = by * res + bx;
          if ((waterMask[bIdx] ?? 0) === 1 || (waterMask[bIdx] ?? 0) === 2) continue;

          if (d <= Math.max(0.5, channelRadius * 0.75)) {
            if (waterMask[bIdx] !== 3) {
              waterMask[bIdx] = 3;
              riverCells += 1;
            }
            heights[bIdx] = Math.min(heights[bIdx] ?? bedElev, bedElev);
          } else {
            // Softly slope riverbanks into the water
            const bankTarget = bedElev + 0.014;
            heights[bIdx] = Math.min(heights[bIdx] ?? bankTarget, (heights[bIdx] ?? bankTarget) * 0.65 + bankTarget * 0.35);
          }
        }
      }
    }
  }

  return { riverCount, riverCells };
}
