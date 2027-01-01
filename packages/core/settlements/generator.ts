import type { GeneratedWorldData } from '@terra/world-config';
import { BIOME_IDS } from '../biomes/classifier';
import { SeededRandom } from '../random';

export type SettlementKind = 'harbor' | 'village' | 'watchtower';

export type BuildingKind = 'house' | 'hall' | 'tower' | 'pier' | 'lighthouse';

export interface SettlementBuilding {
  /** Normalized grid U coordinate in [0, 1]. */
  u: number;
  /** Normalized grid V coordinate in [0, 1]. */
  v: number;
  /** Normalized heightmap elevation in [0, 1]. */
  elevation: number;
  /** Orientation angle in radians around Y axis. */
  rotY: number;
  /** Relative width footprint in world units. */
  width: number;
  /** Relative depth footprint in world units. */
  depth: number;
  /** Relative structure height in world units. */
  height: number;
  kind: BuildingKind;
}

export interface SettlementSite {
  id: string;
  kind: SettlementKind;
  name: string;
  /** Normalized grid U coordinate in [0, 1]. */
  u: number;
  /** Normalized grid V coordinate in [0, 1]. */
  v: number;
  /** Normalized elevation in [0, 1]. */
  elevation: number;
  /** Angle pointing toward nearest bay/coastline (used by harbors). */
  waterAngle: number;
  buildings: SettlementBuilding[];
}

export interface SettlementGenerationOptions {
  seed: string;
  seaLevel: number;
  maxHarbors?: number;
  maxVillages?: number;
  maxWatchtowers?: number;
}

const HARBOR_PREFIXES = ['Port', 'Haven', 'Cove', 'Bay', 'Quay', 'Point'];
const HARBOR_ROOTS = ['Vaelen', 'Maris', 'Sable', 'Orin', 'Cael', 'Nereid', 'Solis', 'Tide'];

const VILLAGE_ROOTS = ['Alder', 'Cairn', 'Linden', 'Vesper', 'Oakhill', 'Mireia', 'Bramble', 'Harrow'];
const VILLAGE_SUFFIXES = ['Hollow', 'Reach', 'Vale', 'Ford', 'Meadow', 'Stead', 'Crossing', 'Green'];

const TOWER_ROOTS = ['Kestrel', 'Aerie', 'Vigil', 'Crown', 'North', 'Spire', 'Warden', 'Ashen'];
const TOWER_SUFFIXES = ['Watch', 'Keep', 'Beacon', 'Spire', 'Overlook', 'Crest'];

interface CandidateCell {
  gx: number;
  gy: number;
  score: number;
  elevation: number;
  waterAngle: number;
}

function sampleHeightBilinear(heightmap: Float32Array, res: number, u: number, v: number): number {
  const fx = Math.max(0, Math.min(res - 1, u * (res - 1)));
  const fy = Math.max(0, Math.min(res - 1, v * (res - 1)));
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const x1 = Math.min(res - 1, x0 + 1);
  const y1 = Math.min(res - 1, y0 + 1);
  const tx = fx - x0;
  const ty = fy - y0;

  const h00 = heightmap[y0 * res + x0] ?? 0;
  const h10 = heightmap[y0 * res + x1] ?? 0;
  const h01 = heightmap[y1 * res + x0] ?? 0;
  const h11 = heightmap[y1 * res + x1] ?? 0;

  const hx0 = h00 + (h10 - h00) * tx;
  const hx1 = h01 + (h11 - h01) * tx;
  return hx0 + (hx1 - hx0) * ty;
}

function localSlopeAt(heightmap: Float32Array, res: number, gx: number, gy: number): number {
  const xL = Math.max(0, gx - 1);
  const xR = Math.min(res - 1, gx + 1);
  const yD = Math.max(0, gy - 1);
  const yU = Math.min(res - 1, gy + 1);
  const dx = (heightmap[gy * res + xR] ?? 0) - (heightmap[gy * res + xL] ?? 0);
  const dy = (heightmap[yU * res + gx] ?? 0) - (heightmap[yD * res + gx] ?? 0);
  return Math.hypot(dx, dy) * res * 0.35;
}

function pickSpacedCandidates(
  candidates: CandidateCell[],
  count: number,
  minDistanceCells: number,
  existing: readonly { gx: number; gy: number }[]
): CandidateCell[] {
  const chosen: CandidateCell[] = [];
  const minDistSq = minDistanceCells * minDistanceCells;

  for (let i = 0; i < candidates.length && chosen.length < count; i += 1) {
    const cand = candidates[i]!;
    let tooClose = false;

    for (const prev of existing) {
      const dx = cand.gx - prev.gx;
      const dy = cand.gy - prev.gy;
      if (dx * dx + dy * dy < minDistSq) {
        tooClose = true;
        break;
      }
    }
    if (tooClose) continue;

    for (const prev of chosen) {
      const dx = cand.gx - prev.gx;
      const dy = cand.gy - prev.gy;
      if (dx * dx + dy * dy < minDistSq) {
        tooClose = true;
        break;
      }
    }
    if (tooClose) continue;

    chosen.push(cand);
  }

  return chosen;
}

/**
 * Deterministically discovers suitable coastal harbors, valley villages, and
 * highland watchtowers directly from generated height, slope, hydrology, and biome grids.
 * Pure math — zero rendering or DOM dependencies.
 */
export function generateProceduralSettlements(
  worldData: GeneratedWorldData,
  options: SettlementGenerationOptions
): SettlementSite[] {
  const res = worldData.resolution;
  const { heightmap, waterMask, biomeMap, moistureMap } = worldData;
  const {
    seed,
    seaLevel,
    maxHarbors = 2,
    maxVillages = 2,
    maxWatchtowers = 1,
  } = options;

  const rng = new SeededRandom(`${seed}::settlements`);
  const invLandSpan = 1 / Math.max(0.01, 1 - seaLevel);
  const invResMinus1 = 1 / (res - 1);
  const scanStep = Math.max(2, Math.floor(res / 56));
  const margin = Math.max(4, Math.floor(res * 0.06));
  const minSiteSpacing = res * 0.2;

  const harborCandidates: CandidateCell[] = [];
  const villageCandidates: CandidateCell[] = [];
  const towerCandidates: CandidateCell[] = [];

  for (let gy = margin; gy < res - margin; gy += scanStep) {
    for (let gx = margin; gx < res - margin; gx += scanStep) {
      const idx = gy * res + gx;
      if ((waterMask[idx] ?? 0) !== 0) continue;

      const h = heightmap[idx] ?? 0;
      if (h <= seaLevel + 0.008) continue;
      const aboveSea = (h - seaLevel) * invLandSpan;
      const slope = localSlopeAt(heightmap, res, gx, gy);
      const biome = biomeMap[idx] ?? 0;
      const jitter = rng.next() * 0.14;

      // 1. Coastal Harbor candidates: gentle shore directly facing shallow ocean bay
      if (aboveSea >= 0.012 && aboveSea <= 0.14 && slope < 0.72) {
        let oceanVecX = 0;
        let oceanVecY = 0;
        let oceanCount = 0;
        let landCount = 0;
        const probeR = Math.max(2, Math.round(res * 0.025));

        for (let oy = -probeR; oy <= probeR; oy += probeR) {
          for (let ox = -probeR; ox <= probeR; ox += probeR) {
            if (ox === 0 && oy === 0) continue;
            const nx = gx + ox;
            const ny = gy + oy;
            if (nx < 0 || ny < 0 || nx >= res || ny >= res) continue;
            const wc = waterMask[ny * res + nx] ?? 0;
            if (wc === 1 || wc === 2) {
              oceanVecX += ox;
              oceanVecY += oy;
              oceanCount += 1;
            } else if (wc === 0) {
              landCount += 1;
            }
          }
        }

        // Ideal sheltered cove: 2..5 ocean neighbors and 3..6 solid land neighbors
        if (oceanCount >= 2 && oceanCount <= 5 && landCount >= 3) {
          const waterAngle = Math.atan2(oceanVecY, oceanVecX);
          const flatnessScore = Math.max(0, 1 - slope / 0.72);
          const shoreScore = 1 - Math.abs(aboveSea - 0.045) / 0.12;
          const score = flatnessScore * 1.15 + shoreScore * 0.8 + jitter;
          harborCandidates.push({ gx, gy, score, elevation: h, waterAngle });
        }
      }

      // 2. River-Valley & Meadow Village candidates: flat habitable interior, ideally near river/lake
      if (
        aboveSea >= 0.045 &&
        aboveSea <= 0.44 &&
        slope < 0.62 &&
        biome !== BIOME_IDS.SNOW &&
        biome !== BIOME_IDS.MOUNTAIN
      ) {
        let freshWaterBonus = 0;
        const rProbe = Math.max(3, Math.round(res * 0.032));
        for (let oy = -rProbe; oy <= rProbe; oy += Math.max(1, Math.floor(rProbe / 2))) {
          for (let ox = -rProbe; ox <= rProbe; ox += Math.max(1, Math.floor(rProbe / 2))) {
            const nx = gx + ox;
            const ny = gy + oy;
            if (nx < 0 || ny < 0 || nx >= res || ny >= res) continue;
            if ((waterMask[ny * res + nx] ?? 0) === 3) {
              freshWaterBonus = 0.85;
              break;
            }
          }
          if (freshWaterBonus > 0) break;
        }

        const biomeBonus =
          biome === BIOME_IDS.GRASSLAND
            ? 0.45
            : biome === BIOME_IDS.TEMPERATE_FOREST
              ? 0.35
              : biome === BIOME_IDS.TROPICAL_FOREST
                ? 0.25
                : biome === BIOME_IDS.DESERT
                  ? 0.18
                  : 0.1;

        const flatnessScore = Math.max(0, 1 - slope / 0.62);
        const moistureBonus = (moistureMap[idx] ?? 0.5) * 0.2;
        const score = flatnessScore * 1.2 + freshWaterBonus + biomeBonus + moistureBonus + jitter;
        villageCandidates.push({ gx, gy, score, elevation: h, waterAngle: 0 });
      }

      // 3. Highland Watchtower candidates: elevated local prominence on a ridge or crest
      if (aboveSea >= 0.32 && aboveSea <= 0.86 && slope < 1.15) {
        const ring = Math.max(3, Math.round(res * 0.03));
        let avgRing = 0;
        let ringSamples = 0;
        for (let a = 0; a < 8; a += 1) {
          const ang = (a * Math.PI) / 4;
          const nx = Math.round(gx + Math.cos(ang) * ring);
          const ny = Math.round(gy + Math.sin(ang) * ring);
          if (nx >= 0 && ny >= 0 && nx < res && ny < res) {
            avgRing += heightmap[ny * res + nx] ?? 0;
            ringSamples += 1;
          }
        }
        avgRing = ringSamples > 0 ? avgRing / ringSamples : h;
        const prominence = h - avgRing;

        if (prominence > 0.012) {
          const score =
            prominence * 14.0 +
            aboveSea * 0.55 +
            Math.max(0, 1 - slope / 1.15) * 0.5 +
            jitter;
          towerCandidates.push({ gx, gy, score, elevation: h, waterAngle: 0 });
        }
      }
    }
  }

  harborCandidates.sort((a, b) => b.score - a.score);
  villageCandidates.sort((a, b) => b.score - a.score);
  towerCandidates.sort((a, b) => b.score - a.score);

  const occupied: { gx: number; gy: number }[] = [];
  const chosenHarbors = pickSpacedCandidates(harborCandidates, maxHarbors, minSiteSpacing, occupied);
  occupied.push(...chosenHarbors);

  const chosenVillages = pickSpacedCandidates(
    villageCandidates,
    maxVillages,
    minSiteSpacing,
    occupied
  );
  occupied.push(...chosenVillages);

  const chosenTowers = pickSpacedCandidates(
    towerCandidates,
    maxWatchtowers,
    minSiteSpacing * 0.9,
    occupied
  );

  const sites: SettlementSite[] = [];
  const usedNames = new Set<string>();

  const uniqueName = (builder: () => string): string => {
    for (let tries = 0; tries < 12; tries += 1) {
      const candidate = builder();
      if (!usedNames.has(candidate)) {
        usedNames.add(candidate);
        return candidate;
      }
    }
    return builder();
  };

  // Assemble Harbors
  chosenHarbors.forEach((site, i) => {
    const u = site.gx * invResMinus1;
    const v = site.gy * invResMinus1;
    const buildings: SettlementBuilding[] = [];
    const dirX = Math.cos(site.waterAngle);
    const dirY = Math.sin(site.waterAngle);
    const tanX = -dirY;
    const tanY = dirX;

    // Timber pier extending into the bay at sea level
    const pierDist = 0.022;
    const pierU = Math.max(0.02, Math.min(0.98, u + dirX * pierDist));
    const pierV = Math.max(0.02, Math.min(0.98, v + dirY * pierDist));
    buildings.push({
      u: pierU,
      v: pierV,
      elevation: seaLevel,
      rotY: -site.waterAngle + Math.PI * 0.5,
      width: 0.075,
      depth: 0.34,
      height: 0.035,
      kind: 'pier',
    });

    // Single solitary coastal lighthouse on the primary harbor headland only
    if (i === 0) {
      const lhU = Math.max(0.02, Math.min(0.98, u + tanX * 0.022 - dirX * 0.008));
      const lhV = Math.max(0.02, Math.min(0.98, v + tanY * 0.022 - dirY * 0.008));
      const lhGx = Math.round(lhU * (res - 1));
      const lhGy = Math.round(lhV * (res - 1));
      if ((waterMask[lhGy * res + lhGx] ?? 0) === 0) {
        buildings.push({
          u: lhU,
          v: lhV,
          elevation: sampleHeightBilinear(heightmap, res, lhU, lhV),
          rotY: 0,
          width: 0.068,
          depth: 0.068,
          height: 0.24,
          kind: 'lighthouse',
        });
      }
    }

    // Harbor warehouse / hall
    buildings.push({
      u,
      v,
      elevation: site.elevation,
      rotY: -site.waterAngle,
      width: 0.13,
      depth: 0.095,
      height: 0.09,
      kind: 'hall',
    });

    // Clustered waterfront cottages inland behind the quay
    const houseCount = 6;
    for (let b = 0; b < houseCount; b += 1) {
      const along = rng.range(-0.032, 0.032);
      const inland = rng.range(0.006, 0.032);
      const bu = Math.max(0.02, Math.min(0.98, u + tanX * along - dirX * inland));
      const bv = Math.max(0.02, Math.min(0.98, v + tanY * along - dirY * inland));
      const bgx = Math.round(bu * (res - 1));
      const bgy = Math.round(bv * (res - 1));
      if ((waterMask[bgy * res + bgx] ?? 0) !== 0) continue;
      if (localSlopeAt(heightmap, res, bgx, bgy) > 1.05) continue;

      buildings.push({
        u: bu,
        v: bv,
        elevation: sampleHeightBilinear(heightmap, res, bu, bv),
        rotY: -site.waterAngle + rng.range(-0.35, 0.35),
        width: rng.range(0.065, 0.095),
        depth: rng.range(0.055, 0.085),
        height: rng.range(0.052, 0.082),
        kind: 'house',
      });
    }

    sites.push({
      id: `harbor-${i + 1}`,
      kind: 'harbor',
      name: uniqueName(() => `${rng.pick(HARBOR_PREFIXES)} ${rng.pick(HARBOR_ROOTS)}`),
      u,
      v,
      elevation: site.elevation,
      waterAngle: site.waterAngle,
      buildings,
    });
  });

  // Assemble Villages
  chosenVillages.forEach((site, i) => {
    const u = site.gx * invResMinus1;
    const v = site.gy * invResMinus1;
    const buildings: SettlementBuilding[] = [];
    const baseAngle = rng.range(0, Math.PI * 2);

    // Central village hall
    buildings.push({
      u,
      v,
      elevation: site.elevation,
      rotY: baseAngle,
      width: 0.125,
      depth: 0.09,
      height: 0.095,
      kind: 'hall',
    });

    // Organic ring of cottages on gentle surrounding land
    const cottageSlots = 9;
    for (let b = 0; b < cottageSlots; b += 1) {
      const ang = (b / cottageSlots) * Math.PI * 2 + rng.range(-0.28, 0.28);
      const dist = rng.range(0.012, 0.036);
      const bu = Math.max(0.02, Math.min(0.98, u + Math.cos(ang) * dist));
      const bv = Math.max(0.02, Math.min(0.98, v + Math.sin(ang) * dist));
      const bgx = Math.round(bu * (res - 1));
      const bgy = Math.round(bv * (res - 1));
      if ((waterMask[bgy * res + bgx] ?? 0) !== 0) continue;
      if (localSlopeAt(heightmap, res, bgx, bgy) > 0.95) continue;

      buildings.push({
        u: bu,
        v: bv,
        elevation: sampleHeightBilinear(heightmap, res, bu, bv),
        rotY: ang + Math.PI * 0.5 + rng.range(-0.25, 0.25),
        width: rng.range(0.062, 0.092),
        depth: rng.range(0.055, 0.082),
        height: rng.range(0.05, 0.078),
        kind: 'house',
      });
    }

    sites.push({
      id: `village-${i + 1}`,
      kind: 'village',
      name: uniqueName(() => `${rng.pick(VILLAGE_ROOTS)} ${rng.pick(VILLAGE_SUFFIXES)}`),
      u,
      v,
      elevation: site.elevation,
      waterAngle: 0,
      buildings,
    });
  });

  // Assemble Highland Watchtowers
  chosenTowers.forEach((site, i) => {
    const u = site.gx * invResMinus1;
    const v = site.gy * invResMinus1;
    const buildings: SettlementBuilding[] = [
      {
        u,
        v,
        elevation: site.elevation,
        rotY: 0,
        width: 0.075,
        depth: 0.075,
        height: 0.23,
        kind: 'tower',
      },
    ];

    // Optional small garrison lodge tucked beside the tower
    const ang = rng.range(0, Math.PI * 2);
    const bu = Math.max(0.02, Math.min(0.98, u + Math.cos(ang) * 0.015));
    const bv = Math.max(0.02, Math.min(0.98, v + Math.sin(ang) * 0.015));
    const bgx = Math.round(bu * (res - 1));
    const bgy = Math.round(bv * (res - 1));
    if ((waterMask[bgy * res + bgx] ?? 0) === 0 && localSlopeAt(heightmap, res, bgx, bgy) < 1.2) {
      buildings.push({
        u: bu,
        v: bv,
        elevation: sampleHeightBilinear(heightmap, res, bu, bv),
        rotY: ang,
        width: 0.075,
        depth: 0.06,
        height: 0.06,
        kind: 'house',
      });
    }

    sites.push({
      id: `watchtower-${i + 1}`,
      kind: 'watchtower',
      name: uniqueName(() => `${rng.pick(TOWER_ROOTS)} ${rng.pick(TOWER_SUFFIXES)}`),
      u,
      v,
      elevation: site.elevation,
      waterAngle: 0,
      buildings,
    });
  });

  return sites;
}
