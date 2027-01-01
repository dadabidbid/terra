import type { WorldConfig, WorldPreset } from './types';

export const ENGINE_VERSION = '0.1.0';
export const CONFIG_SCHEMA_VERSION = 1;

export const DEFAULT_WORLD_CONFIG: WorldConfig = {
  general: {
    seed: 'TERRA-01-CALDERA',
    worldSize: 4096,
    resolution: 256,
  },
  landmass: {
    landform: 'auto',
    islandFrequency: 1.0,
    continentalness: 0.58,
    landmassScale: 1.0,
    coastlineComplexity: 0.54,
    edgeFalloff: 0.68,
    islandCount: 1,
  },
  terrain: {
    elevationScale: 1450,
    mountainIntensity: 0.58,
    roughness: 0.44,
    noiseFrequency: 1.55,
    noiseOctaves: 5,
    valleyIntensity: 0.36,
    smoothing: 0.24,
    erosion: {
      enabled: true,
      iterations: 22000,
      erosionStrength: 0.3,
      depositionStrength: 0.3,
      sedimentCapacity: 0.55,
      terrainHardness: 0.45,
    },
  },
  climate: {
    temperatureBaseline: 0.54,
    temperatureVariation: 0.35,
    moisture: 0.56,
    rainfall: 0.58,
    climateIntensity: 0.6,
  },
  water: {
    seaLevel: 0.36,
    lakeFrequency: 0.25,
    riverIntensity: 0.45,
  },
  rendering: {
    viewMode: 'biome',
    terrainMaterialStyle: 'natural',
    waterAppearance: 'deep-ocean',
    lighting: {
      sunAzimuth: 138,
      sunElevation: 34,
      sunIntensity: 1.25,
      ambientIntensity: 0.35,
    },
    visualQuality: 'high',
    vegetationEnabled: true,
    settlementsEnabled: true,
    cloudsEnabled: true,
    studioBackdrop: 'cerulean',
    weatherMode: 'clear',
    fogDensity: 0.42,
  },
};

function createPresetConfig(overrides: {
  general?: Partial<WorldConfig['general']>;
  landmass?: Partial<WorldConfig['landmass']>;
  terrain?: Partial<Omit<WorldConfig['terrain'], 'erosion'>>;
  climate?: Partial<WorldConfig['climate']>;
  water?: Partial<WorldConfig['water']>;
  rendering?: Partial<Omit<WorldConfig['rendering'], 'lighting'>> & {
    lighting?: Partial<WorldConfig['rendering']['lighting']>;
  };
}): WorldConfig {
  return {
    general: { ...DEFAULT_WORLD_CONFIG.general, ...overrides.general },
    landmass: { ...DEFAULT_WORLD_CONFIG.landmass, ...overrides.landmass },
    terrain: {
      ...DEFAULT_WORLD_CONFIG.terrain,
      ...overrides.terrain,
      erosion: { ...DEFAULT_WORLD_CONFIG.terrain.erosion },
    },
    climate: { ...DEFAULT_WORLD_CONFIG.climate, ...overrides.climate },
    water: { ...DEFAULT_WORLD_CONFIG.water, ...overrides.water },
    rendering: {
      ...DEFAULT_WORLD_CONFIG.rendering,
      ...overrides.rendering,
      lighting: {
        ...DEFAULT_WORLD_CONFIG.rendering.lighting,
        ...overrides.rendering?.lighting,
      },
    },
  };
}

export const WORLD_PRESETS: readonly WorldPreset[] = [
  {
    id: 'volcanic-island',
    name: 'Volcanic Island',
    subtitle: 'Solitary Peak & Caldera',
    coordinatesLabel: '14°22′N · 171°48′W',
    description:
      'A single monumental stratovolcano rising cleanly from broad coastal lava aprons and dark abyssal waters.',
    palettePreview: ['#1A1715', '#5C4A3D', '#C9B9A6'],
    config: createPresetConfig({
      general: { seed: 'CALDERA-8841' },
      landmass: {
        landform: 'solitary-peak',
        continentalness: 0.54,
        coastlineComplexity: 0.56,
        edgeFalloff: 0.74,
      },
      terrain: {
        elevationScale: 2100,
        mountainIntensity: 0.84,
        roughness: 0.48,
        noiseFrequency: 1.45,
        noiseOctaves: 6,
        smoothing: 0.22,
      },
      climate: { temperatureBaseline: 0.64, moisture: 0.48, rainfall: 0.5 },
      water: { seaLevel: 0.35, lakeFrequency: 0.15 },
      rendering: {
        terrainMaterialStyle: 'mineral',
        waterAppearance: 'dark-slate',
        fogDensity: 0.48,
        lighting: { sunAzimuth: 215, sunElevation: 24 },
      },
    }),
  },
  {
    id: 'tropical-archipelago',
    name: 'Tropical Archipelago',
    subtitle: 'Low Emerald Atolls & Lagoons',
    coordinatesLabel: '07°11′S · 149°04′E',
    description:
      'Warm, low-lying coral islands and lush coastal plains surrounded by clear turquoise shallows.',
    palettePreview: ['#1B3B3A', '#3D6B52', '#D8C7A0'],
    config: createPresetConfig({
      general: { seed: 'ATOL-4402' },
      landmass: {
        landform: 'coastal-plains',
        islandFrequency: 1.35,
        continentalness: 0.52,
        landmassScale: 1.05,
        coastlineComplexity: 0.68,
        edgeFalloff: 0.62,
        islandCount: 5,
      },
      terrain: {
        elevationScale: 680,
        mountainIntensity: 0.2,
        roughness: 0.34,
        noiseFrequency: 1.7,
        noiseOctaves: 5,
        smoothing: 0.32,
      },
      climate: { temperatureBaseline: 0.86, moisture: 0.86, rainfall: 0.88 },
      water: { seaLevel: 0.42, lakeFrequency: 0.2 },
      rendering: {
        waterAppearance: 'coastal-clear',
        lighting: { sunAzimuth: 120, sunElevation: 48 },
      },
    }),
  },
  {
    id: 'mountainous-island',
    name: 'Mountainous Island',
    subtitle: 'Twin Peaks & Alpine Saddle',
    coordinatesLabel: '61°49′N · 06°47′W',
    description:
      'Two monumental alpine massifs separated by a sweeping highland pass and framed by sheltered foothills.',
    palettePreview: ['#20242A', '#6E747B', '#EAE6DF'],
    config: createPresetConfig({
      general: { seed: 'MASSIF-9012' },
      landmass: {
        landform: 'twin-peaks',
        continentalness: 0.64,
        coastlineComplexity: 0.58,
        edgeFalloff: 0.68,
      },
      terrain: {
        elevationScale: 2450,
        mountainIntensity: 0.88,
        roughness: 0.5,
        noiseFrequency: 1.5,
        valleyIntensity: 0.48,
        smoothing: 0.22,
      },
      climate: { temperatureBaseline: 0.34, moisture: 0.58, rainfall: 0.62 },
      water: { seaLevel: 0.33, lakeFrequency: 0.35 },
    }),
  },
  {
    id: 'temperate-island',
    name: 'Temperate Island',
    subtitle: 'Sweeping River Valley & Meadows',
    coordinatesLabel: '44°18′N · 124°06′W',
    description:
      'Broad pastoral plains and forested hills bisected by a sinuous river valley draining out to the coast.',
    palettePreview: ['#2C3B2F', '#6B7D5C', '#CFC4AE'],
    config: createPresetConfig({
      general: { seed: 'VERDANT-2048' },
      landmass: {
        landform: 'river-valley',
        continentalness: 0.66,
        coastlineComplexity: 0.48,
        edgeFalloff: 0.64,
      },
      terrain: {
        elevationScale: 1050,
        mountainIntensity: 0.36,
        roughness: 0.36,
        noiseFrequency: 1.35,
        valleyIntensity: 0.58,
        smoothing: 0.34,
      },
      climate: { temperatureBaseline: 0.56, moisture: 0.66, rainfall: 0.68 },
      water: { seaLevel: 0.34, lakeFrequency: 0.3 },
    }),
  },
  {
    id: 'desert-island',
    name: 'Desert Island',
    subtitle: 'Ochre Mesas & Terraced Plateaus',
    coordinatesLabel: '23°51′N · 15°57′W',
    description:
      'Stepped sandstone plateaus, flat-topped arid mesas, and broad sun-bleached coastal basins.',
    palettePreview: ['#523D2D', '#A8825C', '#E4D3B5'],
    config: createPresetConfig({
      general: { seed: 'DUNE-7710' },
      landmass: {
        landform: 'terraced-plateaus',
        continentalness: 0.62,
        coastlineComplexity: 0.42,
        edgeFalloff: 0.72,
      },
      terrain: {
        elevationScale: 1120,
        mountainIntensity: 0.42,
        roughness: 0.32,
        noiseFrequency: 1.35,
        valleyIntensity: 0.44,
        smoothing: 0.28,
      },
      climate: { temperatureBaseline: 0.88, temperatureVariation: 0.22, moisture: 0.14, rainfall: 0.12 },
      water: { seaLevel: 0.32, lakeFrequency: 0.0 },
      rendering: {
        fogDensity: 0.24,
        lighting: { sunAzimuth: 162, sunElevation: 42 },
      },
    }),
  },
  {
    id: 'frozen-wilderness',
    name: 'Frozen Wilderness',
    subtitle: 'Glacial Caldera & Inner Isle',
    coordinatesLabel: '74°08′N · 21°19′W',
    description:
      'An encircling sub-polar highland rim surrounding a vast tranquil inland lake with a central rocky island.',
    palettePreview: ['#182028', '#7A8996', '#EEF1F4'],
    config: createPresetConfig({
      general: { seed: 'BOREAL-3309' },
      landmass: {
        landform: 'caldera-lake',
        continentalness: 0.68,
        coastlineComplexity: 0.56,
        edgeFalloff: 0.66,
      },
      terrain: {
        elevationScale: 1640,
        mountainIntensity: 0.66,
        roughness: 0.44,
        noiseFrequency: 1.45,
        smoothing: 0.26,
      },
      climate: { temperatureBaseline: 0.18, temperatureVariation: 0.22, moisture: 0.52, rainfall: 0.45 },
      water: { seaLevel: 0.35, lakeFrequency: 0.6 },
      rendering: {
        waterAppearance: 'dark-slate',
        weatherMode: 'snow',
        fogDensity: 0.52,
        lighting: { sunAzimuth: 245, sunElevation: 18 },
      },
    }),
  },
  {
    id: 'rolling-highlands',
    name: 'Rolling Highlands',
    subtitle: 'Mountain Spine & Broad Plains',
    coordinatesLabel: '57°14′N · 05°22′W',
    description:
      'A sweeping highland ridge anchoring one flank of the island while wide rolling moorland stretches toward the sea.',
    palettePreview: ['#2D3028', '#6B674E', '#C5B99E'],
    config: createPresetConfig({
      general: { seed: 'HIGHLAND-6120' },
      landmass: {
        landform: 'mountain-spine',
        continentalness: 0.68,
        coastlineComplexity: 0.5,
        edgeFalloff: 0.64,
      },
      terrain: {
        elevationScale: 1380,
        mountainIntensity: 0.62,
        roughness: 0.38,
        noiseFrequency: 1.35,
        smoothing: 0.32,
      },
      climate: { temperatureBaseline: 0.44, moisture: 0.72, rainfall: 0.76 },
      water: { seaLevel: 0.32, lakeFrequency: 0.35 },
      rendering: { fogDensity: 0.56 },
    }),
  },
];
