import type { LandmassConfig } from '@terra/world-config';
import { createDomainWarpedNoise2D, createFbm2D, createSimplexNoise2D } from '../noise';
import type { SeededRandom } from '../random';

export interface IslandDescriptor {
  readonly id: number;
  readonly x: number;
  readonly y: number;
  readonly radius: number;
  readonly weight: number;
  readonly stretchX: number;
  readonly stretchY: number;
  readonly angle: number;
  /** Relative size tier within the archipelago (1.0 = primary main island, down to ~0.35 for small islets). */
  readonly sizeRatio: number;
}

export interface LandmassGenerationResult {
  mask: Float32Array;
  islands: IslandDescriptor[];
  /** Nearest owning island index per cell (-1 in deep ocean). */
  islandIdMap: Int8Array;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / Math.max(1e-6, edge1 - edge0));
  return t * t * (3 - 2 * t);
}

/**
 * Generates realistic power-law target radii so multi-island worlds have
 * natural hierarchies (big main island + medium companion(s) + smaller islets)
 * instead of uniform tiny circles pushed to the corners.
 */
function buildHierarchicalRadii(count: number, scale: number, rng: SeededRandom): number[] {
  const s = 0.8 + scale * 0.22;
  if (count === 1) return [0.76 * scale];
  if (count === 2) {
    return [rng.range(0.5, 0.58) * s, rng.range(0.32, 0.42) * s];
  }
  if (count === 3) {
    return [
      rng.range(0.46, 0.54) * s,
      rng.range(0.31, 0.38) * s,
      rng.range(0.21, 0.27) * s,
    ];
  }

  const radii: number[] = [];
  // Primary dominant island
  radii.push(rng.range(0.42, 0.48) * s);
  // Secondary medium-large island
  radii.push(rng.range(0.29, 0.35) * s);
  // Remaining medium-to-small companion islands & islets
  for (let i = 2; i < count; i += 1) {
    const tier = (i - 2) / Math.max(1, count - 3);
    const lo = 0.26 - tier * 0.08;
    const hi = 0.31 - tier * 0.08;
    radii.push(Math.max(0.16, rng.range(lo, hi) * s));
  }
  return radii;
}

/**
 * Generates a deterministic landmass mask with hierarchical island sizing,
 * natural narrow straits (cohesive archipelagos rather than scattered specks),
 * anisotropic organic silhouettes, and per-cell island ownership.
 */
export function generateLandmassMask(
  resolution: number,
  config: LandmassConfig,
  rng: SeededRandom
): LandmassGenerationResult {
  const mask = new Float32Array(resolution * resolution);
  const islandIdMap = new Int8Array(resolution * resolution).fill(-1);
  const count = Math.max(1, Math.min(9, Math.round(config.islandCount)));
  const scale = Math.max(0.55, Math.min(1.35, config.landmassScale));

  const targetRadii = buildHierarchicalRadii(count, scale, rng);
  const maxRadius = targetRadii[0] ?? 0.72;
  const islands: IslandDescriptor[] = [];

  if (count === 1) {
    islands.push({
      id: 0,
      x: rng.range(-0.06, 0.06),
      y: rng.range(-0.06, 0.06),
      radius: targetRadii[0]!,
      weight: 1.0,
      stretchX: rng.range(0.84, 1.2),
      stretchY: rng.range(0.84, 1.2),
      angle: rng.range(0, Math.PI),
      sizeRatio: 1.0,
    });
  } else {
    // Place the primary main island slightly off-center so companions cluster organically nearby
    const mainAngle = rng.range(0, Math.PI * 2);
    const mainOffset = count === 2 ? rng.range(0.2, 0.28) : rng.range(0.14, 0.24);
    const mainR = targetRadii[0]!;
    islands.push({
      id: 0,
      x: Math.cos(mainAngle) * mainOffset,
      y: Math.sin(mainAngle) * mainOffset,
      radius: mainR,
      weight: 1.0,
      stretchX: rng.range(0.84, 1.22),
      stretchY: rng.range(0.84, 1.22),
      angle: rng.range(0, Math.PI),
      sizeRatio: 1.0,
    });

    // Place companion islands near existing islands with a natural navigable strait (not too far!)
    for (let i = 1; i < count; i += 1) {
      let r = targetRadii[i]!;
      let placed = false;

      for (let attempt = 0; attempt < 110; attempt += 1) {
        // Anchor near the main island (or another placed island) so the archipelago feels cohesive
        const anchor = islands[attempt < 65 ? 0 : rng.int(0, islands.length - 1)]!;
        const theta = rng.range(0, Math.PI * 2);
        // Natural strait gap: narrow enough to feel cohesive, wide enough to stay cleanly separated
        const straitGap = rng.range(0.055, 0.14);
        const dist = anchor.radius * 0.92 + r * 0.92 + straitGap;
        const cx = anchor.x + Math.cos(theta) * dist;
        const cy = anchor.y + Math.sin(theta) * dist;

        const bound = Math.max(0.22, 0.86 - r * 0.85);
        if (Math.abs(cx) > bound || Math.abs(cy) > bound) continue;

        let overlaps = false;
        for (const other of islands) {
          const d = Math.hypot(cx - other.x, cy - other.y);
          if (d < (r + other.radius) * 0.88 + 0.045) {
            overlaps = true;
            break;
          }
        }

        if (!overlaps) {
          islands.push({
            id: i,
            x: cx,
            y: cy,
            radius: r,
            weight: rng.range(0.86, 0.98),
            stretchX: rng.range(0.82, 1.24),
            stretchY: rng.range(0.82, 1.24),
            angle: rng.range(0, Math.PI),
            sizeRatio: Math.min(1, r / maxRadius),
          });
          placed = true;
          break;
        }
      }

      if (!placed) {
        // Graceful fallback along opposite arc with slightly reduced radius
        r *= 0.84;
        const fallbackAngle = mainAngle + Math.PI + (i - 1) * 0.85;
        const fallbackDist = Math.min(0.66, mainR * 0.9 + r * 0.9 + 0.07);
        islands.push({
          id: i,
          x: Math.cos(fallbackAngle) * fallbackDist,
          y: Math.sin(fallbackAngle) * fallbackDist,
          radius: r,
          weight: rng.range(0.84, 0.96),
          stretchX: rng.range(0.85, 1.2),
          stretchY: rng.range(0.85, 1.2),
          angle: rng.range(0, Math.PI),
          sizeRatio: Math.min(1, r / maxRadius),
        });
      }
    }
  }

  const coastSeed = rng.nextUint32();
  const detailSeed = rng.nextUint32();

  const coastFreq = (1.55 + (count > 1 ? 0.35 : 0)) * Math.max(0.45, config.islandFrequency);
  const baseCoast = createFbm2D(createSimplexNoise2D(coastSeed), {
    frequency: coastFreq,
    octaves: 5,
    persistence: 0.54,
    lacunarity: 2.06,
  });
  const warpedCoast = createDomainWarpedNoise2D(baseCoast, `${coastSeed}::fjord`, {
    strength: 0.18 + config.coastlineComplexity * 0.34,
    frequency: coastFreq * 0.85,
    octaves: 3,
  });
  const microCoast = createFbm2D(createSimplexNoise2D(detailSeed), {
    frequency: coastFreq * 2.4,
    octaves: 3,
    persistence: 0.5,
  });

  const falloffExp = 1.55 + config.edgeFalloff * 1.45;
  const continentalBias = (config.continentalness - 0.5) * 0.22;
  const coastScale = 0.45 + config.coastlineComplexity * 0.75;

  // Precompute per-island trig & reciprocals outside the O(resolution^2) pixel loop
  const precomputedIslands = islands.map((isle) => ({
    id: isle.id,
    x: isle.x,
    y: isle.y,
    weight: isle.weight,
    cosA: Math.cos(isle.angle),
    sinA: Math.sin(isle.angle),
    invStretchX: 1 / isle.stretchX,
    invStretchY: 1 / isle.stretchY,
    invRadius: 1 / Math.max(0.08, isle.radius),
  }));
  const islandLen = precomputedIslands.length;
  const invResMinus1 = 1 / (resolution - 1);

  for (let y = 0; y < resolution; y += 1) {
    const ny = y * invResMinus1 * 2 - 1;
    const absNy = ny < 0 ? -ny : ny;
    const row = y * resolution;

    for (let x = 0; x < resolution; x += 1) {
      const nx = x * invResMinus1 * 2 - 1;
      const idx = row + x;

      let best = 0;
      let second = 0;
      let bestId = -1;

      for (let c = 0; c < islandLen; c += 1) {
        const isle = precomputedIslands[c]!;
        const dx = nx - isle.x;
        const dy = ny - isle.y;
        const rx = (dx * isle.cosA + dy * isle.sinA) * isle.invStretchX;
        const ry = (-dx * isle.sinA + dy * isle.cosA) * isle.invStretchY;

        const d = Math.sqrt(rx * rx + ry * ry) * isle.invRadius;
        if (d >= 1) continue;
        const contrib = (1 - Math.pow(d, falloffExp)) * isle.weight;

        if (contrib > best) {
          second = best;
          best = contrib;
          bestId = isle.id;
        } else if (contrib > second) {
          second = contrib;
        }
      }

      if (best <= 0) {
        mask[idx] = 0;
        continue;
      }

      // Carve a crisp strait trough wherever two island halos approach each other
      const straitCarve = count > 1 && second > 0.015 ? (best < second ? best : second) * 1.45 : 0;
      const cleanRadial = best > straitCarve ? best - straitCarve : 0;

      // Skip expensive domain-warped coastline noise in deep ocean where coastInfluence === 0
      let coastPerturb = 0;
      if (cleanRadial > 0.04) {
        const coastInfluence = smoothstep(0.04, 0.5, cleanRadial);
        coastPerturb =
          (warpedCoast(nx, ny) * 0.26 + microCoast(nx, ny) * 0.08) * coastScale * coastInfluence;
      }

      const absNx = nx < 0 ? -nx : nx;
      const edgeDist = absNx > absNy ? absNx : absNy;
      const rimAttenuation = edgeDist <= 0.82 ? 1 : 1 - smoothstep(0.82, 0.985, edgeDist);

      const combined = clamp01(
        (cleanRadial + coastPerturb + continentalBias * cleanRadial) * rimAttenuation
      );

      mask[idx] = combined;
      if (combined > 0.14) {
        islandIdMap[idx] = bestId;
      }
    }
  }

  return { mask, islands, islandIdMap };
}
