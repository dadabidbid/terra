export type HeightmapResolution = 128 | 256 | 512 | 1024;

export type ViewMode =
  | 'biome'
  | 'elevation'
  | 'temperature'
  | 'moisture'
  | 'wireframe';

export type TerrainMaterialStyle = 'natural' | 'mineral' | 'cartographic';

export type WaterAppearance = 'deep-ocean' | 'coastal-clear' | 'dark-slate';

export type VisualQuality = 'low' | 'medium' | 'high';

export type StudioBackdrop = 'cerulean' | 'parchment' | 'nocturne';

export type WeatherMode = 'clear' | 'rain' | 'snow';

export type LandformArchetype =
  | 'auto'
  | 'coastal-plains'
  | 'solitary-peak'
  | 'twin-peaks'
  | 'caldera-lake'
  | 'river-valley'
  | 'mountain-spine'
  | 'terraced-plateaus';

export type ResolvedLandform = Exclude<LandformArchetype, 'auto'> | 'organic';

export interface GeneralConfig {
  /** Textual or numerical seed string deterministically hashed into PRNG streams. */
  seed: string;
  /** Physical world extent in meters along each axis. */
  worldSize: number;
  /** Grid resolution along each axis (resolution x resolution samples). */
  resolution: HeightmapResolution;
}

export interface LandmassConfig {
  landform: LandformArchetype;
  islandFrequency: number;
  continentalness: number;
  landmassScale: number;
  coastlineComplexity: number;
  edgeFalloff: number;
  islandCount: number;
}

export interface ErosionConfig {
  enabled: boolean;
  iterations: number;
  erosionStrength: number;
  depositionStrength: number;
  sedimentCapacity: number;
  terrainHardness: number;
}

export interface TerrainConfig {
  /** Vertical elevation multiplier in meters mapped from normalized [0, 1] heightmap. */
  elevationScale: number;
  mountainIntensity: number;
  roughness: number;
  noiseFrequency: number;
  noiseOctaves: number;
  valleyIntensity: number;
  smoothing: number;
  erosion: ErosionConfig;
}

export interface ClimateConfig {
  /** Mean sea-level temperature in normalized [0, 1] space (0 = polar, 1 = equatorial). */
  temperatureBaseline: number;
  temperatureVariation: number;
  moisture: number;
  rainfall: number;
  climateIntensity: number;
}

export interface WaterConfig {
  /** Normalized ocean surface threshold in [0, 1]. */
  seaLevel: number;
  lakeFrequency: number;
  /** Density/strength of D8 flow-accumulation river networks in [0, 1]. */
  riverIntensity: number;
}

export interface LightingConfig {
  /** Sun compass direction in degrees [0, 360). */
  sunAzimuth: number;
  /** Sun elevation angle above horizon in degrees [5, 85]. */
  sunElevation: number;
  sunIntensity: number;
  ambientIntensity: number;
}

export interface RenderingConfig {
  viewMode: ViewMode;
  terrainMaterialStyle: TerrainMaterialStyle;
  waterAppearance: WaterAppearance;
  lighting: LightingConfig;
  visualQuality: VisualQuality;
  vegetationEnabled: boolean;
  settlementsEnabled: boolean;
  cloudsEnabled: boolean;
  studioBackdrop: StudioBackdrop;
  weatherMode: WeatherMode;
  /** Atmospheric mist & horizon fog density in [0, 1]. */
  fogDensity: number;
}

/**
 * Pure deterministic configuration describing how a world is generated and rendered.
 * Project identity fields (id, name, timestamps, engine version) live on the World envelope.
 */
export interface WorldConfig {
  general: GeneralConfig;
  landmass: LandmassConfig;
  terrain: TerrainConfig;
  climate: ClimateConfig;
  water: WaterConfig;
  rendering: RenderingConfig;
}

export interface WorldMetadata {
  worldSize: number;
  resolution: number;
  resolvedLandform: ResolvedLandform;
  minimumElevation: number;
  maximumElevation: number;
  averageElevation: number;
  landCoverage: number;
  waterCoverage: number;
  biomeDistribution: Record<string, number>;
  generationTimeMs: number;
}

export interface World {
  id: string;
  name: string;
  generationVersion: string;
  configSchemaVersion: number;
  config: WorldConfig;
  metadata: WorldMetadata;
  createdAt: string;
  updatedAt: string;
}

/**
 * Numerical generated grids transferred zero-copy between Web Worker and main thread
 * and stored separately from JSON metadata in IndexedDB.
 */
export interface GeneratedWorldData {
  resolution: number;
  heightmap: Float32Array;
  waterMask: Uint8Array;
  temperatureMap: Float32Array;
  moistureMap: Float32Array;
  biomeMap: Uint8Array;
}

export interface WorldPreset {
  id: string;
  name: string;
  subtitle: string;
  coordinatesLabel: string;
  description: string;
  palettePreview: readonly [string, string, string];
  config: WorldConfig;
}

export type GenerationStage =
  | 'seed-init'
  | 'landmass'
  | 'terrain'
  | 'processing'
  | 'erosion'
  | 'sea-level'
  | 'climate'
  | 'biomes'
  | 'hydrology'
  | 'assembly';

export type GenerationWorkerRequest =
  | {
      type: 'START_GENERATION';
      jobId: number;
      config: WorldConfig;
    }
  | {
      type: 'CANCEL_GENERATION';
      jobId: number;
    };

export type GenerationWorkerResponse =
  | {
      type: 'GENERATION_PROGRESS';
      jobId: number;
      stage: GenerationStage;
      stageIndex: number;
      totalStages: number;
      progress: number;
    }
  | {
      type: 'GENERATION_COMPLETE';
      jobId: number;
      metadata: WorldMetadata;
      data: GeneratedWorldData;
    }
  | {
      type: 'GENERATION_ERROR';
      jobId: number;
      errorCode: string;
      message: string;
    }
  | {
      type: 'GENERATION_CANCELLED';
      jobId: number;
    };
