import type { ResolvedLandform, WorldConfig } from '@terra/world-config';
import { applyHydraulicErosion, applyThermalErosion } from '../erosion/erosion';
import type { IslandDescriptor, LandmassGenerationResult } from '../landmass/mask';
import {
  createDomainWarpedNoise2D,
  createFbm2D,
  createRidgedFbm2D,
  createSimplexNoise2D,
} from '../noise';
import type { SeededRandom } from '../random';
import { Heightmap } from './heightmap';

export interface GeneratedTerrainOutput {
  heightmap: Heightmap;
  resolvedLandform: ResolvedLandform;
  carvedWaterMask: Uint8Array;
}

interface IslandGeomorphProfile {
  island: IslandDescriptor;
  landform: ResolvedLandform;
  cosA: number;
  sinA: number;
  peakX: number;
  peakY: number;
  twin1X: number;
  twin1Y: number;
  twin2X: number;
  twin2Y: number;
  twin2Scale: number;
  calderaRadius: number;
  innerIslandRadius: number;
  spineOffset: number;
  riverFreq: number;
  riverPhase: number;
  riverAmp: number;
  /** Organic seed-driven tectonic uplift parameters (used in 'organic' Auto mode & companion islands). */
  tectonicOffsetX: number;
  tectonicOffsetY: number;
  tectonicFreq: number;
  ridgeCoverage: number;
  reliefMultiplier: number;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / Math.max(1e-6, edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function softTerrace(value: number, steps: number, sharpness: number): number {
  const scaled = value * steps;
  const base = Math.floor(scaled);
  const frac = scaled - base;
  const smoothFrac = smoothstep(0.5 - sharpness, 0.5 + sharpness, frac);
  return (base + smoothFrac) / steps;
}

export function resolveLandformArchetype(
  config: WorldConfig,
  _rng?: SeededRandom
): ResolvedLandform {
  return config.landmass.landform === 'auto' ? 'organic' : config.landmass.landform;
}

function buildIslandProfiles(
  islands: readonly IslandDescriptor[],
  config: WorldConfig,
  rng: SeededRandom
): IslandGeomorphProfile[] {
  const primaryLandform = resolveLandformArchetype(config, rng);

  return islands.map((island, idx) => {
    const iRng = rng.fork(`island-geo-${island.id}`);

    // Pure seed-driven organic geography when Auto is selected;
    // when an explicit specialty landform is selected, apply it ONLY to the main island (idx === 0)
    // while companion islands stay natural organic islands so landmarks are never weirdly duplicated!
    const landform: ResolvedLandform = idx === 0 ? primaryLandform : 'organic';

    const orientation = iRng.range(0, Math.PI * 2);
    const cosA = Math.cos(orientation);
    const sinA = Math.sin(orientation);
    const twinSep = iRng.range(0.32, 0.44);
    const spineSide = iRng.boolean(0.5) ? 1 : -1;

    // Continuous seed-driven tectonic personality: naturally spans gentle plains -> mixed hills -> dramatic peaks
    const sizeBase = 0.65 + island.sizeRatio * 0.38;
    const organicCharacter = iRng.range(0.42, 1.18);
    const reliefMultiplier =
      idx === 0 && landform !== 'organic'
        ? iRng.range(0.95, 1.06)
        : Math.max(0.32, Math.min(1.18, sizeBase * organicCharacter));

    return {
      island,
      landform,
      cosA,
      sinA,
      peakX: iRng.range(-0.18, 0.18),
      peakY: iRng.range(-0.18, 0.18),
      twin1X: cosA * twinSep,
      twin1Y: sinA * twinSep,
      twin2X: -cosA * twinSep * iRng.range(0.82, 1.04),
      twin2Y: -sinA * twinSep * iRng.range(0.82, 1.04),
      twin2Scale: iRng.range(0.76, 0.96),
      calderaRadius: iRng.range(0.42, 0.5),
      innerIslandRadius: iRng.range(0.16, 0.22),
      spineOffset: spineSide * iRng.range(0.15, 0.26),
      riverFreq: iRng.range(2.2, 3.2),
      riverPhase: iRng.range(0, Math.PI * 2),
      riverAmp: iRng.range(0.09, 0.15),
      tectonicOffsetX: iRng.range(-12, 12),
      tectonicOffsetY: iRng.range(-12, 12),
      tectonicFreq: iRng.range(0.68, 1.25),
      ridgeCoverage: iRng.range(0.28, 0.72),
      reliefMultiplier,
    };
  });
}

/**
 * Generates realistic multi-scale terrain where EVERY island (single or multi-island)
 * receives full local geomorphology, sculpted ridges, and deterministic hydraulic/thermal erosion.
 */
export function generateTerrainHeightmap(
  resolution: number,
  config: WorldConfig,
  landmassData: LandmassGenerationResult | Float32Array,
  rng: SeededRandom
): GeneratedTerrainOutput {
  // Backward-compatible overload if a bare Float32Array mask is passed in unit tests
  const landmassMask = landmassData instanceof Float32Array ? landmassData : landmassData.mask;
  const islands: IslandDescriptor[] =
    landmassData instanceof Float32Array
      ? [
          {
            id: 0,
            x: 0,
            y: 0,
            radius: 0.76,
            weight: 1,
            stretchX: 1,
            stretchY: 1,
            angle: 0,
            sizeRatio: 1,
          },
        ]
      : landmassData.islands;
  const islandIdMap =
    landmassData instanceof Float32Array
      ? new Int8Array(resolution * resolution).fill(0)
      : landmassData.islandIdMap;

  const heightmap = new Heightmap(resolution);
  const carvedWaterMask = new Uint8Array(resolution * resolution);

  const { terrain, landmass } = config;
  // Fixed geological shelf datum (0.35) so Sea Level cleanly floods/drains coasts
  const GEOLOGICAL_DATUM = 0.35;
  const landHeadroom = 1 - GEOLOGICAL_DATUM;
  const isArchipelago = islands.length > 1;

  const profiles = buildIslandProfiles(islands, config, rng);
  const resolvedLandform = profiles[0]?.landform ?? 'organic';

  const baseSeed = rng.nextUint32();
  const ridgeSeed = rng.nextUint32();
  const regionSeed = rng.nextUint32();
  const warpSeedX = rng.nextUint32();
  const warpSeedY = rng.nextUint32();
  const detailSeed = rng.nextUint32();
  const erosionRng = rng.fork('erosion');

  // Scale noise frequency gently when there are multiple islands so smaller islands still have rich local detail!
  const freq = Math.max(0.7, terrain.noiseFrequency) * (isArchipelago ? 1.18 : 1.0);
  const octaves = Math.max(3, Math.min(8, Math.round(terrain.noiseOctaves)));
  const persistence = 0.42 + terrain.roughness * 0.22;

  const rollingBase = createFbm2D(createSimplexNoise2D(baseSeed), {
    frequency: freq * 0.95,
    octaves,
    persistence,
    lacunarity: 2.04,
  });
  const warpedHills = createDomainWarpedNoise2D(rollingBase, `${baseSeed}::hills`, {
    strength: 0.22 + landmass.coastlineComplexity * 0.16,
    frequency: freq * 0.65,
    octaves: 3,
  });

  const primaryRidges = createRidgedFbm2D(createSimplexNoise2D(ridgeSeed), {
    frequency: freq * 1.18,
    octaves: Math.max(4, octaves),
    persistence: 0.48 + terrain.roughness * 0.16,
    lacunarity: 2.1,
  });

  const regionalMaskNoise = createFbm2D(createSimplexNoise2D(regionSeed), {
    frequency: 1.0,
    octaves: 3,
    persistence: 0.52,
  });

  const microDetail = createFbm2D(createSimplexNoise2D(detailSeed), {
    frequency: freq * 2.8,
    octaves: 3,
    persistence: 0.48,
  });
  const macroWarpX = createFbm2D(createSimplexNoise2D(warpSeedX), {
    frequency: 1.05,
    octaves: 3,
  });
  const macroWarpY = createFbm2D(createSimplexNoise2D(warpSeedY), {
    frequency: 1.05,
    octaves: 3,
  });

  const mIntensity = Math.max(0.1, terrain.mountainIntensity);
  const vIntensity = terrain.valleyIntensity;

  for (let y = 0; y < resolution; y += 1) {
    const ny = (y / (resolution - 1)) * 2 - 1;
    for (let x = 0; x < resolution; x += 1) {
      const nx = (x / (resolution - 1)) * 2 - 1;
      const idx = y * resolution + x;
      const rawMask = landmassMask[idx] ?? 0;

      const coastStart = isArchipelago ? 0.28 : 0.24;
      const coastEnd = isArchipelago ? 0.6 : 0.58;
      const landFactor = smoothstep(coastStart, coastEnd, rawMask);

      const seabed = clamp01(rawMask / coastStart) * (GEOLOGICAL_DATUM * 0.94);

      if (landFactor <= 0.0005) {
        heightmap.data[idx] = seabed;
        continue;
      }

      // Resolve owning island's local normalized coordinates [-1, 1] so every island
      // gets the full richness of a 1-island geomorphology pass!
      const ownerIdx = islandIdMap[idx] ?? 0;
      const profile = profiles[ownerIdx >= 0 ? ownerIdx : 0] ?? profiles[0]!;
      const isle = profile.island;

      const invR = 1 / Math.max(0.14, isle.radius);
      const lx = (nx - isle.x) * invR;
      const ly = (ny - isle.y) * invR;

      const wx = lx + macroWarpX(nx * 1.1, ny * 1.1) * 0.16;
      const wy = ly + macroWarpY(nx * 1.1, ny * 1.1) * 0.16;

      // Sample multi-octave noise in world space (plus subtle per-island scale boost for crisp peaks on smaller isles)
      const localFreqBoost = 1 + (1 - isle.sizeRatio) * 0.45;
      const hills = (warpedHills(nx * localFreqBoost, ny * localFreqBoost) + 1) * 0.5;
      const ridges = primaryRidges(nx * localFreqBoost, ny * localFreqBoost);
      const regionVal = (regionalMaskNoise(wx, wy) + 1) * 0.5;
      const micro = microDetail(nx, ny) * 0.045 * (0.4 + terrain.roughness * 0.8);

      let aboveSea = 0;

      switch (profile.landform) {
        case 'organic': {
          // Pure continuous seed-driven geography: low-frequency tectonic uplift separates
          // open rolling plains/valleys from natural localized mountain ranges — zero rigid templates!
          const tx = wx * profile.tectonicFreq + profile.tectonicOffsetX;
          const ty = wy * profile.tectonicFreq + profile.tectonicOffsetY;
          const tectonicUplift = (regionalMaskNoise(tx, ty) + 1) * 0.5;

          const mountainThreshold = 1 - profile.ridgeCoverage;
          const mountainRegion = smoothstep(
            Math.max(0.15, mountainThreshold - 0.12),
            Math.min(0.95, mountainThreshold + 0.36),
            tectonicUplift
          );

          const valleySignal =
            1 - Math.abs(warpedHills(lx * 1.1 + profile.tectonicOffsetX * 0.2, ly * 1.1));
          const valleyCarve = Math.pow(valleySignal, 3.2) * vIntensity * 0.18;

          const plainsBase = 0.045 + hills * 0.2 + micro;
          const rangeElev =
            Math.pow(mountainRegion, 1.15) *
            (0.28 + Math.pow(ridges, 0.95) * 0.72) *
            (0.32 + mIntensity * 0.78);

          aboveSea = Math.max(0.018, plainsBase + rangeElev - valleyCarve) * landFactor * landHeadroom;
          break;
        }

        case 'coastal-plains': {
          const broadPlains = 0.05 + hills * 0.2;
          const rollingBluffs =
            smoothstep(0.42, 0.84, regionVal) * (0.08 + ridges * 0.18 * mIntensity);
          aboveSea = (broadPlains + rollingBluffs + micro * 0.8) * landFactor * landHeadroom;
          break;
        }

        case 'solitary-peak': {
          const dPeak = Math.hypot(wx - profile.peakX, wy - profile.peakY);
          const massifMask = Math.exp(-(dPeak * dPeak) / (0.42 * 0.42));
          const apronMask = Math.exp(-(dPeak * dPeak) / (0.72 * 0.72));

          const coastalHills = (0.05 + hills * 0.18 + ridges * 0.08 * apronMask) * landFactor;
          const peakMassif =
            massifMask *
            (0.42 + Math.pow(ridges, 0.95) * 0.68) *
            (0.55 + mIntensity * 0.58) *
            landFactor;

          aboveSea = (coastalHills + peakMassif + micro) * landHeadroom;
          break;
        }

        case 'twin-peaks': {
          const d1 = Math.hypot(wx - profile.twin1X, wy - profile.twin1Y);
          const d2 = Math.hypot(wx - profile.twin2X, wy - profile.twin2Y);
          const m1 = Math.exp(-(d1 * d1) / (0.32 * 0.32));
          const m2 = Math.exp(-(d2 * d2) / (0.3 * 0.3)) * profile.twin2Scale;
          const massifMask = Math.max(m1, m2) + Math.min(m1, m2) * 0.2;

          const alongAxis = wx * profile.cosA + wy * profile.sinA;
          const saddleCarve =
            Math.exp(-(alongAxis * alongAxis) / (0.16 * 0.16)) * 0.12 * vIntensity;

          const baseTerrain = (0.05 + hills * 0.2 + ridges * 0.08) * landFactor;
          const peaks =
            massifMask *
            (0.44 + Math.pow(ridges, 0.95) * 0.68) *
            (0.55 + mIntensity * 0.58) *
            landFactor;

          aboveSea =
            Math.max(0.02, baseTerrain + peaks - saddleCarve * landFactor + micro) * landHeadroom;
          break;
        }

        case 'caldera-lake': {
          const dist = Math.hypot(wx, wy);
          const ringDelta = dist - profile.calderaRadius;
          const outerRing = Math.exp(-(ringDelta * ringDelta) / (0.2 * 0.2));
          const innerIsle = Math.exp(
            -(dist * dist) / (profile.innerIslandRadius * profile.innerIslandRadius)
          );

          const inLakeMoat =
            dist > profile.innerIslandRadius * 1.05 && dist < profile.calderaRadius - 0.07;

          if (inLakeMoat && rawMask > coastStart + 0.04) {
            const moatFactor =
              smoothstep(profile.innerIslandRadius * 0.98, profile.calderaRadius * 0.56, dist) *
              (1 - smoothstep(profile.calderaRadius * 0.64, profile.calderaRadius - 0.03, dist));
            if (moatFactor > 0.16) {
              carvedWaterMask[idx] = 1;
              aboveSea = -0.045;
              break;
            }
          }

          const ringMountains =
            outerRing * (0.28 + ridges * 0.56 * (0.5 + mIntensity * 0.6) + hills * 0.16);
          const centralPeak =
            innerIsle * (0.26 + ridges * 0.52 * (0.5 + mIntensity * 0.6) + hills * 0.12);
          const outerApron =
            dist > profile.calderaRadius ? (0.05 + hills * 0.18 + ridges * 0.1) * landFactor : 0;

          aboveSea =
            (Math.max(outerApron, ringMountains * landFactor, centralPeak) + micro) * landHeadroom;
          break;
        }

        case 'river-valley': {
          const u = lx * profile.cosA + ly * profile.sinA;
          const v = -lx * profile.sinA + ly * profile.cosA;
          const meander =
            Math.sin(u * profile.riverFreq + profile.riverPhase) * profile.riverAmp +
            macroWarpX(u * 0.85, v * 0.85) * 0.075;
          const distToRiver = Math.abs(v - meander);

          const riverHalfWidth = 0.038 + smoothstep(0.65, -0.75, u) * 0.025;
          if (rawMask > coastStart && distToRiver < riverHalfWidth) {
            carvedWaterMask[idx] = 1;
            aboveSea = -0.03;
            break;
          }

          const bankRise = smoothstep(riverHalfWidth, riverHalfWidth + 0.07, distToRiver);
          const valleyWalls = smoothstep(0.06, 0.38, distToRiver);
          const headwaterMassif = smoothstep(-0.25, 0.75, u);

          const valleyFloor = 0.035 + hills * 0.12;
          const flankingMountains =
            valleyWalls *
            (0.14 +
              hills * 0.2 +
              ridges * (0.28 + headwaterMassif * 0.45) * (0.45 + mIntensity * 0.6));

          aboveSea =
            (valleyFloor + flankingMountains + micro) * bankRise * landFactor * landHeadroom;
          break;
        }

        case 'mountain-spine': {
          const u = wx * profile.cosA + wy * profile.sinA;
          const v = -wx * profile.sinA + wy * profile.cosA;
          const spineCurve = profile.spineOffset + Math.sin(u * 2.1) * 0.15;
          const distToSpine = Math.abs(v - spineCurve);
          const longTaper = Math.exp(-(u * u) / (0.68 * 0.68));
          const spineMask =
            Math.exp(-(distToSpine * distToSpine) / (0.25 * 0.25)) * longTaper;

          const broadPlains = (0.045 + hills * 0.19 + ridges * 0.06) * landFactor;
          const mountainRange =
            spineMask *
            (0.38 + Math.pow(ridges, 0.95) * 0.68) *
            (0.55 + mIntensity * 0.58) *
            landFactor;

          aboveSea = (broadPlains + mountainRange + micro) * landHeadroom;
          break;
        }

        case 'terraced-plateaus': {
          const rawMesa =
            (0.08 + hills * 0.48 + ridges * 0.34 * mIntensity * (0.4 + regionVal * 0.6)) *
            landFactor;
          const stepped = softTerrace(clamp01(rawMesa), 4, 0.16);
          const gorge =
            Math.pow(1 - Math.abs(macroWarpY(nx * 1.5, ny * 1.5)), 4.5) *
            0.2 *
            vIntensity *
            landFactor;
          aboveSea = Math.max(0.02, stepped * 0.82 - gorge + micro) * landHeadroom;
          break;
        }
      }

      if (carvedWaterMask[idx] === 1) {
        heightmap.data[idx] = clamp01(Math.max(0.04, GEOLOGICAL_DATUM + aboveSea));
      } else {
        const scaledAbove = aboveSea * profile.reliefMultiplier;
        const landElev = GEOLOGICAL_DATUM + scaledAbove;
        heightmap.data[idx] = clamp01(seabed * (1 - landFactor) + landElev * landFactor);
      }
    }
  }

  // Real physical erosion pass controlled by config.terrain.erosion
  if (terrain.erosion.enabled) {
    const resScale =
      resolution <= 128 ? 0.4 : resolution <= 256 ? 1.0 : resolution <= 512 ? 1.7 : 2.3;
    const baseDroplets = Math.max(2000, Math.min(60000, terrain.erosion.iterations || 22000));
    const dropletBudget = Math.round(baseDroplets * resScale);
    const hardnessFactor = 1.15 - Math.max(0, Math.min(1, terrain.erosion.terrainHardness)) * 0.65;

    applyHydraulicErosion(heightmap, erosionRng, {
      droplets: dropletBudget,
      seaLevel: GEOLOGICAL_DATUM,
      erodeSpeed: Math.max(0.05, terrain.erosion.erosionStrength * hardnessFactor),
      depositSpeed: Math.max(0.05, terrain.erosion.depositionStrength),
      sedimentCapacityFactor: 2.2 + terrain.erosion.sedimentCapacity * 4.5 + mIntensity * 1.1,
    });

    applyThermalErosion(heightmap, 3, 0.022, 0.28 * hardnessFactor);
  }

  if (terrain.smoothing > 0.28) {
    heightmap.smooth(Math.min(0.55, (terrain.smoothing - 0.25) * 0.85), 1);
  }

  for (let i = 0; i < carvedWaterMask.length; i += 1) {
    if (carvedWaterMask[i] === 1) {
      heightmap.data[i] = Math.min(heightmap.data[i] ?? GEOLOGICAL_DATUM, GEOLOGICAL_DATUM - 0.018);
    }
  }

  return {
    heightmap: heightmap.clamp(0, 1),
    resolvedLandform,
    carvedWaterMask,
  };
}
