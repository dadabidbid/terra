/**
 * @terra/core — Pure deterministic procedural generation engine.
 *
 * Architectural boundary: this package must never import React, Next.js,
 * Three.js, or browser DOM APIs.
 */
export * from './random';
export * from './noise';
export { Heightmap } from './terrain/heightmap';
export type { HeightmapStats } from './terrain/heightmap';
export {
  applySculptBrush,
  createSculptOverrides,
  cloneSculptOverrides,
  hasSculptEdits,
  resampleSculptOverrides,
  applySculptOverridesToWorld,
} from './terrain/sculpt';
export type { SculptTool, SculptBrushStroke, SculptOverrides } from './terrain/sculpt';
export { generateLandmassMask } from './landmass/mask';
export type { IslandDescriptor, LandmassGenerationResult } from './landmass/mask';
export {
  generateTerrainHeightmap,
  resolveLandformArchetype,
} from './terrain/generator';
export type { GeneratedTerrainOutput } from './terrain/generator';
export { computeCoastDistanceField, computeClimateFields } from './climate/model';
export type { ClimateFields } from './climate/model';
export {
  BIOME_IDS,
  BIOME_REGISTRY,
  BIOME_BY_ID,
  BIOME_NAMES,
  DEFAULT_BIOME_THRESHOLDS,
  classifyCellBiome,
  classifyBiomeMap,
} from './biomes/classifier';
export type {
  BiomeId,
  BiomeDefinition,
  BiomeThresholds,
  BiomeClassificationResult,
} from './biomes/classifier';
export { applyHydraulicErosion, applyThermalErosion } from './erosion/erosion';
export type { HydraulicErosionParams } from './erosion/erosion';
export { applyBasicInlandLakes } from './hydrology/lakes';
export { generateFlowRivers } from './hydrology/rivers';
export type { RiverNetworkResult } from './hydrology/rivers';
export { generateProceduralSettlements } from './settlements/generator';
export type {
  BuildingKind,
  SettlementBuilding,
  SettlementGenerationOptions,
  SettlementKind,
  SettlementSite,
} from './settlements/generator';
export { generateWorld } from './generation/pipeline';
export type {
  PipelineProgress,
  GenerateWorldOptions,
  GenerateWorldResult,
} from './generation/pipeline';
