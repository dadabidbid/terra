import {
  validateWorldConfig,
  type GeneratedWorldData,
  type GenerationStage,
  type WorldConfig,
  type WorldMetadata,
} from '@terra/world-config';
import { classifyBiomeMap } from '../biomes/classifier';
import { computeClimateFields, computeCoastDistanceField } from '../climate/model';
import { applyBasicInlandLakes } from '../hydrology/lakes';
import { generateFlowRivers } from '../hydrology/rivers';
import { generateLandmassMask } from '../landmass/mask';
import { SeededRandom } from '../random';
import { generateTerrainHeightmap } from '../terrain/generator';

export interface PipelineProgress {
  stage: GenerationStage;
  stageIndex: number;
  totalStages: number;
  progress: number;
}

export interface GenerateWorldOptions {
  onProgress?: (progress: PipelineProgress) => void;
  isCancelled?: () => boolean;
}

export interface GenerateWorldResult {
  metadata: WorldMetadata;
  data: GeneratedWorldData;
}

const ACTIVE_STAGES: readonly GenerationStage[] = [
  'seed-init',
  'landmass',
  'terrain',
  'sea-level',
  'climate',
  'hydrology',
  'biomes',
  'assembly',
];

function checkCancelled(options?: GenerateWorldOptions): void {
  if (options?.isCancelled?.()) {
    throw new Error('GENERATION_CANCELLED');
  }
}

function reportStage(stage: GenerationStage, options?: GenerateWorldOptions): void {
  const idx = ACTIVE_STAGES.indexOf(stage);
  const total = ACTIVE_STAGES.length;
  options?.onProgress?.({
    stage,
    stageIndex: idx >= 0 ? idx : 0,
    totalStages: total,
    progress: idx >= 0 ? (idx + 1) / total : 1,
  });
}

/**
 * Deterministic end-to-end world generation pipeline.
 *
 * Pure computation: never reads wall-clock time for world values and never
 * touches browser DOM / React / Three.js APIs.
 */
export function generateWorld(
  config: WorldConfig,
  options?: GenerateWorldOptions
): GenerateWorldResult {
  const t0 = typeof performance !== 'undefined' ? performance.now() : 0;

  const validation = validateWorldConfig(config);
  if (!validation.valid) {
    const first = validation.issues[0];
    throw new Error(
      `Invalid WorldConfig (${first?.path ?? 'unknown'}): ${first?.message ?? 'Validation failed'}`
    );
  }

  const res = config.general.resolution;
  const cellCount = res * res;
  const seaLevel = config.water.seaLevel;

  // Stage 1: Seed Initialization
  checkCancelled(options);
  reportStage('seed-init', options);
  const rootRng = new SeededRandom(config.general.seed);
  const landmassRng = rootRng.fork('landmass');
  const terrainRng = rootRng.fork('terrain');
  const climateRng = rootRng.fork('climate');
  const hydrologyRng = rootRng.fork('hydrology');

  // Stage 2: Landmass Mask & Hierarchical Island Descriptors
  checkCancelled(options);
  reportStage('landmass', options);
  const landmassResult = generateLandmassMask(res, config.landmass, landmassRng);

  // Stage 3: Base Heightmap & Per-Island Geomorphology Features
  checkCancelled(options);
  reportStage('terrain', options);
  const { heightmap, resolvedLandform, carvedWaterMask } = generateTerrainHeightmap(
    res,
    config,
    landmassResult,
    terrainRng
  );

  // Stage 4: Sea-Level & Ocean Mask (0 = land, 1 = shallow ocean, 2 = deep ocean, 3 = lake/river)
  checkCancelled(options);
  reportStage('sea-level', options);
  const waterMask = new Uint8Array(cellCount);
  const shallowThreshold = Math.max(0, seaLevel - 0.1);
  for (let i = 0; i < cellCount; i += 1) {
    const h = heightmap.data[i] ?? 0;
    if (h <= shallowThreshold) {
      waterMask[i] = 2;
    } else if (carvedWaterMask[i] === 1) {
      waterMask[i] = 3; // carved river channel or caldera lake
    } else if (h <= seaLevel) {
      waterMask[i] = 1;
    } else {
      waterMask[i] = 0;
    }
  }

  // Stage 5: Climate Calculation (temperature, moisture, rainfall) — reuse single coast distance pass
  checkCancelled(options);
  reportStage('climate', options);
  const coastDistance = computeCoastDistanceField(res, waterMask);
  const { temperatureMap, moistureMap } = computeClimateFields(
    heightmap,
    waterMask,
    seaLevel,
    config.climate,
    climateRng,
    coastDistance
  );

  // Stage 6: Inland Hydrology — Natural Valley Lakes + Watershed-to-Sea Rivers
  checkCancelled(options);
  reportStage('hydrology', options);
  applyBasicInlandLakes(
    heightmap,
    waterMask,
    moistureMap,
    coastDistance,
    seaLevel,
    config.water.lakeFrequency,
    hydrologyRng
  );
  generateFlowRivers(
    heightmap,
    waterMask,
    moistureMap,
    coastDistance,
    seaLevel,
    config.water.riverIntensity
  );

  // Stage 7: Biome Classification
  checkCancelled(options);
  reportStage('biomes', options);
  const { biomeMap, distribution } = classifyBiomeMap(
    heightmap.data,
    waterMask,
    temperatureMap,
    moistureMap,
    seaLevel
  );

  // Stage 8: World Data & Metadata Assembly
  checkCancelled(options);
  reportStage('assembly', options);
  const stats = heightmap.computeStats(seaLevel, config.terrain.elevationScale);

  // Accurate water coverage including inland lakes
  let waterCells = 0;
  for (let i = 0; i < cellCount; i += 1) {
    if ((waterMask[i] ?? 0) > 0) waterCells += 1;
  }
  const waterCoverage = waterCells / cellCount;
  const landCoverage = 1 - waterCoverage;

  const generationTimeMs =
    typeof performance !== 'undefined' ? Number((performance.now() - t0).toFixed(2)) : 0;

  return {
    metadata: {
      worldSize: config.general.worldSize,
      resolution: res,
      resolvedLandform,
      minimumElevation: Math.round(stats.minMeters),
      maximumElevation: Math.round(stats.maxMeters),
      averageElevation: Math.round(stats.meanMeters),
      landCoverage: Number(landCoverage.toFixed(4)),
      waterCoverage: Number(waterCoverage.toFixed(4)),
      biomeDistribution: distribution,
      generationTimeMs,
    },
    data: {
      resolution: res,
      heightmap: heightmap.data,
      waterMask,
      temperatureMap,
      moistureMap,
      biomeMap,
    },
  };
}
