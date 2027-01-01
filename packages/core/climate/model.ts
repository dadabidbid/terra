import type { ClimateConfig } from '@terra/world-config';
import { createFbm2D, createSimplexNoise2D } from '../noise';
import type { SeededRandom } from '../random';
import type { Heightmap } from '../terrain/heightmap';

export interface ClimateFields {
  temperatureMap: Float32Array;
  moistureMap: Float32Array;
  rainfallMap: Float32Array;
}

/**
 * Fast two-pass Chamfer distance transform computing normalized distance [0, 1]
 * from each cell to the nearest ocean cell (waterMask > 0).
 */
export function computeCoastDistanceField(
  resolution: number,
  waterMask: Uint8Array
): Float32Array {
  const count = resolution * resolution;
  const dist = new Float32Array(count);
  const maxDist = resolution * 0.45;
  const INF = resolution * 4;

  for (let i = 0; i < count; i += 1) {
    dist[i] = (waterMask[i] ?? 0) > 0 ? 0 : INF;
  }

  // Forward pass (top-left -> bottom-right)
  for (let y = 0; y < resolution; y += 1) {
    const row = y * resolution;
    for (let x = 0; x < resolution; x += 1) {
      let d = dist[row + x] ?? INF;
      if (d === 0) continue;
      if (x > 0) d = Math.min(d, (dist[row + x - 1] ?? INF) + 1);
      if (y > 0) {
        const up = (y - 1) * resolution;
        d = Math.min(d, (dist[up + x] ?? INF) + 1);
        if (x > 0) d = Math.min(d, (dist[up + x - 1] ?? INF) + 1.414);
        if (x < resolution - 1) d = Math.min(d, (dist[up + x + 1] ?? INF) + 1.414);
      }
      dist[row + x] = d;
    }
  }

  // Backward pass (bottom-right -> top-left)
  for (let y = resolution - 1; y >= 0; y -= 1) {
    const row = y * resolution;
    for (let x = resolution - 1; x >= 0; x -= 1) {
      let d = dist[row + x] ?? INF;
      if (d === 0) continue;
      if (x < resolution - 1) d = Math.min(d, (dist[row + x + 1] ?? INF) + 1);
      if (y < resolution - 1) {
        const dn = (y + 1) * resolution;
        d = Math.min(d, (dist[dn + x] ?? INF) + 1);
        if (x > 0) d = Math.min(d, (dist[dn + x - 1] ?? INF) + 1.414);
        if (x < resolution - 1) d = Math.min(d, (dist[dn + x + 1] ?? INF) + 1.414);
      }
      dist[row + x] = d;
    }
  }

  for (let i = 0; i < count; i += 1) {
    const v = dist[i] ?? maxDist;
    dist[i] = Math.min(1, v / Math.max(1, maxDist));
  }

  return dist;
}

/**
 * Computes normalized [0, 1] temperature, moisture, and rainfall fields using:
 * - Latitude gradient and elevation lapse rate above sea level
 * - Coastal proximity moisture boost and maritime thermal moderation
 * - Prevailing-wind orographic precipitation/rain-shadow approximation
 * - Seeded climate variation noise
 */
export function computeClimateFields(
  heightmap: Heightmap,
  waterMask: Uint8Array,
  seaLevel: number,
  config: ClimateConfig,
  rng: SeededRandom,
  precomputedCoastDist?: Float32Array
): ClimateFields {
  const res = heightmap.resolution;
  const count = res * res;
  const temperatureMap = new Float32Array(count);
  const moistureMap = new Float32Array(count);
  const rainfallMap = new Float32Array(count);

  const coastDist = precomputedCoastDist ?? computeCoastDistanceField(res, waterMask);

  const tempNoise = createFbm2D(createSimplexNoise2D(rng.nextUint32()), {
    frequency: 1.65,
    octaves: 3,
    persistence: 0.5,
  });
  const moistNoise = createFbm2D(createSimplexNoise2D(rng.nextUint32()), {
    frequency: 2.05,
    octaves: 4,
    persistence: 0.52,
  });

  const intensity = Math.max(0.1, Math.min(1.5, config.climateIntensity));
  const invLandSpan = 1 / Math.max(0.01, 1 - seaLevel);

  // Simple west-to-east prevailing wind pass for subtle orographic rain shadow
  const windMoisture = new Float32Array(count);
  for (let y = 0; y < res; y += 1) {
    const row = y * res;
    let airMoisture = 0.55 + config.moisture * 0.4;
    let prevElev = seaLevel;
    for (let x = 0; x < res; x += 1) {
      const idx = row + x;
      const h = heightmap.data[idx] ?? 0;
      const isWater = (waterMask[idx] ?? 0) > 0;
      if (isWater) {
        airMoisture = Math.min(1, airMoisture + 0.045);
        prevElev = seaLevel;
      } else {
        const climb = Math.max(0, h - prevElev);
        // Windward rise precipitates; leeward descent stays drier
        const rainOut = climb * 1.85;
        airMoisture = Math.max(0.12, Math.min(1, airMoisture - rainOut + 0.004));
        prevElev = h;
      }
      windMoisture[idx] = airMoisture;
    }
  }

  for (let y = 0; y < res; y += 1) {
    const ny = (y / (res - 1)) * 2 - 1;
    // Cooler toward north/south poles, moderated by climateIntensity
    const latitudeCooling = Math.abs(ny) * 0.28 * intensity;
    const row = y * res;

    for (let x = 0; x < res; x += 1) {
      const nx = (x / (res - 1)) * 2 - 1;
      const idx = row + x;
      const h = heightmap.data[idx] ?? 0;
      const aboveSea = Math.max(0, (h - seaLevel) * invLandSpan);
      const distFromCoast = coastDist[idx] ?? 0;

      // Elevation lapse rate + latitude + subtle maritime moderation near water
      const lapseCooling = Math.pow(aboveSea, 1.08) * 0.62;
      const noiseDelta = tempNoise(nx, ny) * config.temperatureVariation * 0.32 * intensity;
      const coastalModeration = (1 - distFromCoast) * (0.5 - config.temperatureBaseline) * 0.12;
      const temp =
        config.temperatureBaseline - latitudeCooling - lapseCooling + noiseDelta + coastalModeration;
      const clampedTemp = temp < 0 ? 0 : temp > 1 ? 1 : temp;
      temperatureMap[idx] = clampedTemp;

      // Coastal humidity + prevailing wind + noise - high-altitude drying
      const coastalBoost = (1 - distFromCoast) * 0.26;
      const windTerm = ((windMoisture[idx] ?? 0.5) - 0.5) * 0.28 * intensity;
      const moistDelta = moistNoise(nx, ny) * 0.24 * intensity;
      const baseMoist = config.moisture * 0.65 + config.rainfall * 0.35;
      const rawMoist = baseMoist + coastalBoost + windTerm + moistDelta - aboveSea * 0.16;
      const clampedMoist = rawMoist < 0 ? 0 : rawMoist > 1 ? 1 : rawMoist;
      moistureMap[idx] = clampedMoist;

      // Rainfall peaks where moisture and warm/orographic condensation coincide
      const orographicLift = Math.min(0.2, aboveSea * 0.25);
      const rawRain = clampedMoist * 0.72 + config.rainfall * 0.28 + orographicLift - (1 - clampedTemp) * 0.12;
      rainfallMap[idx] = rawRain < 0 ? 0 : rawRain > 1 ? 1 : rawRain;
    }
  }

  return { temperatureMap, moistureMap, rainfallMap };
}
