export const BIOME_IDS = {
  DEEP_OCEAN: 0,
  SHALLOW_OCEAN: 1,
  BEACH: 2,
  GRASSLAND: 3,
  TEMPERATE_FOREST: 4,
  TROPICAL_FOREST: 5,
  DESERT: 6,
  TUNDRA: 7,
  MOUNTAIN: 8,
  SNOW: 9,
  INLAND_LAKE: 10,
} as const;

export type BiomeId = (typeof BIOME_IDS)[keyof typeof BIOME_IDS];

export interface BiomeDefinition {
  readonly id: BiomeId;
  readonly key: string;
  readonly name: string;
  readonly category: 'aquatic' | 'coastal' | 'terrestrial';
  /** sRGB [0-255] color used for Biome Map PNG exports and Inspector swatches. */
  readonly mapColor: readonly [number, number, number];
  /** Hex swatch for UI legends. */
  readonly hex: string;
}

export const BIOME_REGISTRY: readonly BiomeDefinition[] = [
  {
    id: BIOME_IDS.DEEP_OCEAN,
    key: 'deep-ocean',
    name: 'Deep Ocean',
    category: 'aquatic',
    mapColor: [22, 39, 54],
    hex: '#162736',
  },
  {
    id: BIOME_IDS.SHALLOW_OCEAN,
    key: 'shallow-ocean',
    name: 'Shallow Ocean',
    category: 'aquatic',
    mapColor: [61, 102, 122],
    hex: '#3D667A',
  },
  {
    id: BIOME_IDS.BEACH,
    key: 'beach',
    name: 'Beach & Coast',
    category: 'coastal',
    mapColor: [212, 195, 154],
    hex: '#D4C39A',
  },
  {
    id: BIOME_IDS.GRASSLAND,
    key: 'grassland',
    name: 'Grassland',
    category: 'terrestrial',
    mapColor: [118, 140, 92],
    hex: '#768C5C',
  },
  {
    id: BIOME_IDS.TEMPERATE_FOREST,
    key: 'temperate-forest',
    name: 'Temperate Forest',
    category: 'terrestrial',
    mapColor: [64, 92, 62],
    hex: '#405C3E',
  },
  {
    id: BIOME_IDS.TROPICAL_FOREST,
    key: 'tropical-forest',
    name: 'Tropical Forest',
    category: 'terrestrial',
    mapColor: [40, 82, 60],
    hex: '#28523C',
  },
  {
    id: BIOME_IDS.DESERT,
    key: 'desert',
    name: 'Desert',
    category: 'terrestrial',
    mapColor: [194, 158, 108],
    hex: '#C29E6C',
  },
  {
    id: BIOME_IDS.TUNDRA,
    key: 'tundra',
    name: 'Tundra',
    category: 'terrestrial',
    mapColor: [122, 130, 120],
    hex: '#7A8278',
  },
  {
    id: BIOME_IDS.MOUNTAIN,
    key: 'mountain',
    name: 'Mountainous',
    category: 'terrestrial',
    mapColor: [102, 92, 84],
    hex: '#665C54',
  },
  {
    id: BIOME_IDS.SNOW,
    key: 'snow',
    name: 'Snow & Alpine',
    category: 'terrestrial',
    mapColor: [236, 234, 226],
    hex: '#ECEAE2',
  },
  {
    id: BIOME_IDS.INLAND_LAKE,
    key: 'inland-lake',
    name: 'Lake & River',
    category: 'aquatic',
    mapColor: [84, 132, 156],
    hex: '#54849C',
  },
];

export const BIOME_BY_ID: ReadonlyMap<number, BiomeDefinition> = new Map(
  BIOME_REGISTRY.map((b) => [b.id, b])
);

export const BIOME_NAMES: Record<number, string> = Object.fromEntries(
  BIOME_REGISTRY.map((b) => [b.id, b.name])
);

export interface BiomeThresholds {
  beachMaxAboveSea: number;
  mountainMinAboveSea: number;
  snowMinAboveSea: number;
  tundraMaxTemp: number;
  desertMaxMoisture: number;
  desertMinTemp: number;
  tropicalMinMoisture: number;
  tropicalMinTemp: number;
  temperateForestMinMoisture: number;
}

export const DEFAULT_BIOME_THRESHOLDS: BiomeThresholds = {
  beachMaxAboveSea: 0.048,
  mountainMinAboveSea: 0.56,
  snowMinAboveSea: 0.78,
  tundraMaxTemp: 0.25,
  desertMaxMoisture: 0.3,
  desertMinTemp: 0.52,
  tropicalMinMoisture: 0.64,
  tropicalMinTemp: 0.62,
  temperateForestMinMoisture: 0.46,
};

/**
 * Classifies a single cell into a BiomeId using explicit configurable rules.
 */
export function classifyCellBiome(
  waterCode: number,
  aboveSea: number,
  temperature: number,
  moisture: number,
  thresholds: BiomeThresholds = DEFAULT_BIOME_THRESHOLDS
): BiomeId {
  if (waterCode === 2) return BIOME_IDS.DEEP_OCEAN;
  if (waterCode === 1) return BIOME_IDS.SHALLOW_OCEAN;
  if (waterCode === 3) return BIOME_IDS.INLAND_LAKE;

  if (aboveSea < thresholds.beachMaxAboveSea) return BIOME_IDS.BEACH;
  if (
    (aboveSea >= thresholds.snowMinAboveSea && temperature < 0.48) ||
    (aboveSea >= thresholds.mountainMinAboveSea && temperature < thresholds.tundraMaxTemp)
  ) {
    return BIOME_IDS.SNOW;
  }
  if (aboveSea >= thresholds.mountainMinAboveSea) return BIOME_IDS.MOUNTAIN;

  if (temperature < thresholds.tundraMaxTemp) {
    return moisture < 0.2 ? BIOME_IDS.MOUNTAIN : BIOME_IDS.TUNDRA;
  }
  if (moisture < thresholds.desertMaxMoisture && temperature >= thresholds.desertMinTemp) {
    return BIOME_IDS.DESERT;
  }
  if (moisture >= thresholds.tropicalMinMoisture && temperature >= thresholds.tropicalMinTemp) {
    return BIOME_IDS.TROPICAL_FOREST;
  }
  if (moisture >= thresholds.temperateForestMinMoisture) {
    return BIOME_IDS.TEMPERATE_FOREST;
  }
  return BIOME_IDS.GRASSLAND;
}

export interface BiomeClassificationResult {
  biomeMap: Uint8Array;
  distribution: Record<string, number>;
}

export function classifyBiomeMap(
  heightmapData: Float32Array,
  waterMask: Uint8Array,
  temperatureMap: Float32Array,
  moistureMap: Float32Array,
  seaLevel: number,
  thresholds: BiomeThresholds = DEFAULT_BIOME_THRESHOLDS
): BiomeClassificationResult {
  const count = heightmapData.length;
  const biomeMap = new Uint8Array(count);
  const counts = new Uint32Array(BIOME_REGISTRY.length);
  const invLandSpan = 1 / Math.max(0.01, 1 - seaLevel);

  for (let i = 0; i < count; i += 1) {
    const h = heightmapData[i] ?? 0;
    const aboveSea = Math.max(0, (h - seaLevel) * invLandSpan);
    const id = classifyCellBiome(
      waterMask[i] ?? 0,
      aboveSea,
      temperatureMap[i] ?? 0.5,
      moistureMap[i] ?? 0.5,
      thresholds
    );
    biomeMap[i] = id;
    counts[id] = (counts[id] ?? 0) + 1;
  }

  const distribution: Record<string, number> = {};
  for (let id = 0; id < counts.length; id += 1) {
    const c = counts[id] ?? 0;
    if (c > 0) {
      const def = BIOME_BY_ID.get(id);
      distribution[def?.name ?? `Biome ${id}`] = Number((c / count).toFixed(4));
    }
  }

  return { biomeMap, distribution };
}
