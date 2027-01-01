import type { SeededRandom } from '../random';
import type { Heightmap } from '../terrain/heightmap';

export interface HydraulicErosionParams {
  /** Number of simulated raindrops (default scales with resolution). */
  droplets: number;
  inertia: number;
  sedimentCapacityFactor: number;
  minSedimentCapacity: number;
  erodeSpeed: number;
  depositSpeed: number;
  evaporateSpeed: number;
  gravity: number;
  maxLifetime: number;
  seaLevel: number;
}

const DEFAULT_HYDRAULIC_PARAMS: HydraulicErosionParams = {
  droplets: 18000,
  inertia: 0.08,
  sedimentCapacityFactor: 3.8,
  minSedimentCapacity: 0.008,
  erodeSpeed: 0.28,
  depositSpeed: 0.28,
  evaporateSpeed: 0.015,
  gravity: 4.0,
  maxLifetime: 34,
  seaLevel: 0.35,
};

/**
 * Deterministic particle-based hydraulic erosion (Beyer / Lague formulation).
 *
 * Simulates thousands of raindrops rolling downhill across the heightmap,
 * carving branching dendritic drainage gullies, sharpening mountain ridges,
 * and depositing smooth alluvial sediment fans in valleys.
 */
export function applyHydraulicErosion(
  heightmap: Heightmap,
  rng: SeededRandom,
  overrides: Partial<HydraulicErosionParams> = {}
): void {
  const params: HydraulicErosionParams = { ...DEFAULT_HYDRAULIC_PARAMS, ...overrides };
  const res = heightmap.resolution;
  const map = heightmap.data;
  if (res < 8 || params.droplets <= 0) return;

  // Flat typed brush offsets for zero tuple destructuring inside droplet loop
  const brushOx = new Int8Array([-1, 0, 1, -1, 0, 1, -1, 0, 1]);
  const brushOy = new Int8Array([-1, -1, -1, 0, 0, 0, 1, 1, 1]);
  const brushW = new Float32Array([
    0.0625, 0.125, 0.0625, 0.125, 0.25, 0.125, 0.0625, 0.125, 0.0625,
  ]);

  const maxCoord = res - 2.001;

  for (let d = 0; d < params.droplets; d += 1) {
    let posX = 1 + rng.next() * (res - 3);
    let posY = 1 + rng.next() * (res - 3);

    // Skip deep ocean spawns so droplets concentrate work on landmass
    const startIdx = Math.floor(posY) * res + Math.floor(posX);
    if ((map[startIdx] ?? 0) <= params.seaLevel + 0.01) {
      continue;
    }

    let dirX = 0;
    let dirY = 0;
    let speed = 1.0;
    let water = 1.0;
    let sediment = 0.0;

    for (let step = 0; step < params.maxLifetime; step += 1) {
      const nodeX = Math.floor(posX);
      const nodeY = Math.floor(posY);
      const cellOffsetX = posX - nodeX;
      const cellOffsetY = posY - nodeY;
      const idx = nodeY * res + nodeX;

      const hNW = map[idx] ?? 0;
      const hNE = map[idx + 1] ?? hNW;
      const hSW = map[idx + res] ?? hNW;
      const hSE = map[idx + res + 1] ?? hNW;

      // Bilinear height & analytical gradient inside cell
      const gradX = (hNE - hNW) * (1 - cellOffsetY) + (hSE - hSW) * cellOffsetY;
      const gradY = (hSW - hNW) * (1 - cellOffsetX) + (hSE - hNE) * cellOffsetX;
      const height =
        hNW * (1 - cellOffsetX) * (1 - cellOffsetY) +
        hNE * cellOffsetX * (1 - cellOffsetY) +
        hSW * (1 - cellOffsetX) * cellOffsetY +
        hSE * cellOffsetX * cellOffsetY;

      dirX = dirX * params.inertia - gradX * (1 - params.inertia);
      dirY = dirY * params.inertia - gradY * (1 - params.inertia);

      const len = Math.hypot(dirX, dirY);
      if (len < 1e-6) {
        const angle = rng.next() * Math.PI * 2;
        dirX = Math.cos(angle);
        dirY = Math.sin(angle);
      } else {
        dirX /= len;
        dirY /= len;
      }

      posX += dirX;
      posY += dirY;

      // Stop if droplet leaves grid or enters the ocean
      if (posX < 1 || posX >= maxCoord || posY < 1 || posY >= maxCoord) {
        break;
      }

      const newNodeX = Math.floor(posX);
      const newNodeY = Math.floor(posY);
      const newOx = posX - newNodeX;
      const newOy = posY - newNodeY;
      const newIdx = newNodeY * res + newNodeX;

      const nhNW = map[newIdx] ?? 0;
      const nhNE = map[newIdx + 1] ?? nhNW;
      const nhSW = map[newIdx + res] ?? nhNW;
      const nhSE = map[newIdx + res + 1] ?? nhNW;
      const newHeight =
        nhNW * (1 - newOx) * (1 - newOy) +
        nhNE * newOx * (1 - newOy) +
        nhSW * (1 - newOx) * newOy +
        nhSE * newOx * newOy;

      const deltaHeight = newHeight - height;
      const capacity = Math.max(
        -deltaHeight * speed * water * params.sedimentCapacityFactor,
        params.minSedimentCapacity
      );

      if (sediment > capacity || deltaHeight > 0) {
        // Deposit sediment on flat/uphill transitions
        const amountToDeposit =
          deltaHeight > 0
            ? Math.min(deltaHeight, sediment)
            : (sediment - capacity) * params.depositSpeed;
        sediment -= amountToDeposit;

        map[idx] = hNW + amountToDeposit * (1 - cellOffsetX) * (1 - cellOffsetY);
        map[idx + 1] = hNE + amountToDeposit * cellOffsetX * (1 - cellOffsetY);
        map[idx + res] = hSW + amountToDeposit * (1 - cellOffsetX) * cellOffsetY;
        map[idx + res + 1] = hSE + amountToDeposit * cellOffsetX * cellOffsetY;
      } else {
        // Erode downhill using smooth 3x3 brush to carve natural gullies
        const amountToErode = Math.min(
          (capacity - sediment) * params.erodeSpeed,
          -deltaHeight
        );

        for (let b = 0; b < 9; b += 1) {
          const bx = nodeX + (brushOx[b] as number);
          const by = nodeY + (brushOy[b] as number);
          if (bx < 1 || bx >= res - 1 || by < 1 || by >= res - 1) continue;
          const bIdx = by * res + bx;
          const cur = map[bIdx] ?? 0;
          const take = amountToErode * (brushW[b] as number);
          const delta = cur < take ? cur : take;
          map[bIdx] = cur - delta;
          sediment += delta;
        }
      }

      if (newHeight <= params.seaLevel) {
        break;
      }

      speed = Math.sqrt(Math.max(0.01, speed * speed + Math.max(0, -deltaHeight) * params.gravity));
      water *= 1 - params.evaporateSpeed;
    }
  }
}

/**
 * Thermal talus relaxation: moves material downhill whenever slope exceeds a natural
 * angle of repose, creating realistic scree slopes at mountain bases without blurring ridge tops.
 */
export function applyThermalErosion(
  heightmap: Heightmap,
  iterations = 4,
  talusAngle = 0.018,
  strength = 0.35
): void {
  const res = heightmap.resolution;
  const map = heightmap.data;
  const delta = new Float32Array(map.length);

  for (let iter = 0; iter < iterations; iter += 1) {
    delta.fill(0);
    for (let y = 1; y < res - 1; y += 1) {
      const row = y * res;
      for (let x = 1; x < res - 1; x += 1) {
        const idx = row + x;
        const h = map[idx] as number;

        const dL = h - (map[idx - 1] as number);
        const dR = h - (map[idx + 1] as number);
        const dD = h - (map[idx - res] as number);
        const dU = h - (map[idx + res] as number);

        let maxDiff = 0;
        let totalExcess = 0;
        if (dL > talusAngle) {
          totalExcess += dL;
          if (dL > maxDiff) maxDiff = dL;
        }
        if (dR > talusAngle) {
          totalExcess += dR;
          if (dR > maxDiff) maxDiff = dR;
        }
        if (dD > talusAngle) {
          totalExcess += dD;
          if (dD > maxDiff) maxDiff = dD;
        }
        if (dU > talusAngle) {
          totalExcess += dU;
          if (dU > maxDiff) maxDiff = dU;
        }

        if (totalExcess > 0) {
          const transfer = strength * (maxDiff - talusAngle) * 0.5;
          const invExcess = transfer / totalExcess;
          delta[idx] = (delta[idx] as number) - transfer;
          if (dL > talusAngle) delta[idx - 1] = (delta[idx - 1] as number) + dL * invExcess;
          if (dR > talusAngle) delta[idx + 1] = (delta[idx + 1] as number) + dR * invExcess;
          if (dD > talusAngle) delta[idx - res] = (delta[idx - res] as number) + dD * invExcess;
          if (dU > talusAngle) delta[idx + res] = (delta[idx + res] as number) + dU * invExcess;
        }
      }
    }

    for (let i = 0; i < map.length; i += 1) {
      const next = (map[i] as number) + (delta[i] as number);
      map[i] = next < 0 ? 0 : next > 1 ? 1 : next;
    }
  }
}
