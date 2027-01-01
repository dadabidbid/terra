import type { HeightmapResolution, WeatherMode, WorldConfig } from './types';

export interface ConfigValidationIssue {
  path: string;
  message: string;
}

export interface ConfigValidationResult {
  valid: boolean;
  issues: ConfigValidationIssue[];
}

const VALID_RESOLUTIONS = new Set<HeightmapResolution>([128, 256, 512, 1024]);
const VALID_WEATHER_MODES = new Set<WeatherMode>(['clear', 'rain', 'snow']);

function isFiniteInRange(value: number, min: number, max: number): boolean {
  return Number.isFinite(value) && value >= min && value <= max;
}

export function validateWorldConfig(config: WorldConfig): ConfigValidationResult {
  const issues: ConfigValidationIssue[] = [];

  if (typeof config.general.seed !== 'string' || config.general.seed.trim().length === 0) {
    issues.push({ path: 'general.seed', message: 'Seed must be a non-empty string.' });
  }

  if (!isFiniteInRange(config.general.worldSize, 256, 65536)) {
    issues.push({
      path: 'general.worldSize',
      message: 'World size must be between 256 and 65536 meters.',
    });
  }

  if (!VALID_RESOLUTIONS.has(config.general.resolution)) {
    issues.push({
      path: 'general.resolution',
      message: 'Resolution must be one of 128, 256, 512, or 1024.',
    });
  }

  if (!isFiniteInRange(config.landmass.continentalness, 0, 1)) {
    issues.push({
      path: 'landmass.continentalness',
      message: 'Continentalness must be within [0, 1].',
    });
  }

  if (!isFiniteInRange(config.landmass.edgeFalloff, 0, 1)) {
    issues.push({
      path: 'landmass.edgeFalloff',
      message: 'Edge falloff must be within [0, 1].',
    });
  }

  if (!isFiniteInRange(config.terrain.elevationScale, 50, 10000)) {
    issues.push({
      path: 'terrain.elevationScale',
      message: 'Elevation scale must be between 50 and 10000 meters.',
    });
  }

  if (
    !Number.isInteger(config.terrain.noiseOctaves) ||
    config.terrain.noiseOctaves < 1 ||
    config.terrain.noiseOctaves > 10
  ) {
    issues.push({
      path: 'terrain.noiseOctaves',
      message: 'Noise octaves must be an integer between 1 and 10.',
    });
  }

  if (!isFiniteInRange(config.water.seaLevel, 0, 1)) {
    issues.push({ path: 'water.seaLevel', message: 'Sea level must be within [0, 1].' });
  }

  if (!isFiniteInRange(config.climate.temperatureBaseline, 0, 1)) {
    issues.push({
      path: 'climate.temperatureBaseline',
      message: 'Temperature baseline must be within [0, 1].',
    });
  }

  if (!isFiniteInRange(config.climate.moisture, 0, 1)) {
    issues.push({ path: 'climate.moisture', message: 'Moisture must be within [0, 1].' });
  }

  if (!VALID_WEATHER_MODES.has(config.rendering.weatherMode)) {
    issues.push({
      path: 'rendering.weatherMode',
      message: 'Weather mode must be clear, rain, or snow.',
    });
  }

  if (!isFiniteInRange(config.rendering.fogDensity, 0, 1)) {
    issues.push({
      path: 'rendering.fogDensity',
      message: 'Fog density must be within [0, 1].',
    });
  }

  return {
    valid: issues.length === 0,
    issues,
  };
}
