import * as THREE from 'three';
import { BIOME_IDS } from '@terra/core';
import type {
  GeneratedWorldData,
  TerrainMaterialStyle,
  ViewMode,
  WorldConfig,
} from '@terra/world-config';

export const TERRAIN_WORLD_SPAN = 12;

export function getVerticalScale(elevationScale: number): number {
  return Math.max(0.85, Math.min(3.6, (elevationScale / 1450) * 2.15));
}

type RGB = readonly [number, number, number];

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / Math.max(1e-6, edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function mixRgb(a: RGB, b: RGB, t: number): RGB {
  const c = clamp01(t);
  return [
    a[0] + (b[0] - a[0]) * c,
    a[1] + (b[1] - a[1]) * c,
    a[2] + (b[2] - a[2]) * c,
  ];
}

function hexToLinearRgb(hex: number): RGB {
  const c = new THREE.Color(hex);
  return [c.r, c.g, c.b];
}

// Precomputed linear RGB swatches for smooth, photorealistic geological blending
const NATURAL = {
  deepBed: hexToLinearRgb(0x101c26),
  shallowBed: hexToLinearRgb(0x3a5d68),
  wetSand: hexToLinearRgb(0x8a795d),
  drySand: hexToLinearRgb(0xcab792),
  desert: hexToLinearRgb(0xb89464),
  savanna: hexToLinearRgb(0x7c844d),
  meadow: hexToLinearRgb(0x526b42),
  temperateForest: hexToLinearRgb(0x324a31),
  tropicalForest: hexToLinearRgb(0x21442e),
  tundra: hexToLinearRgb(0x697062),
  screeRock: hexToLinearRgb(0x5c554e),
  darkBasalt: hexToLinearRgb(0x38332f),
  alpineRock: hexToLinearRgb(0x6e6862),
  snow: hexToLinearRgb(0xebe9e2),
  lakeWater: hexToLinearRgb(0x386a80),
};

// Mineral editorial palette harmonized with Terra's Pantone identity
const MINERAL = {
  deepBed: hexToLinearRgb(0x17110f),
  shallowBed: hexToLinearRgb(0x352520),
  sand: hexToLinearRgb(0xb6a78b),
  lowland: hexToLinearRgb(0x4d332a),
  midland: hexToLinearRgb(0x6d4a3d),
  highland: hexToLinearRgb(0x8fa6bd),
  cliff: hexToLinearRgb(0x3f1b1a),
  peak: hexToLinearRgb(0xf5efc6),
  lake: hexToLinearRgb(0x6a89a8),
};

const CARTO = {
  deepBed: hexToLinearRgb(0x24313f),
  shallowBed: hexToLinearRgb(0x7692b0),
  coast: hexToLinearRgb(0xf5efc6),
  mid: hexToLinearRgb(0xa5bcd6),
  ridge: hexToLinearRgb(0x6f4339),
  peak: hexToLinearRgb(0x4d0e12),
  lake: hexToLinearRgb(0x6d93b5),
};

function computeVertexColor(
  viewMode: ViewMode,
  style: TerrainMaterialStyle,
  height: number,
  seaLevel: number,
  slope: number,
  biomeId: number,
  temp: number,
  moisture: number,
  microVar: number
): RGB {
  if (viewMode === 'elevation') {
    if (height <= seaLevel) {
      const d = height / Math.max(0.01, seaLevel);
      return mixRgb(hexToLinearRgb(0x192330), hexToLinearRgb(0x537394), d);
    }
    const h = (height - seaLevel) / Math.max(0.01, 1 - seaLevel);
    if (h < 0.35) {
      return mixRgb(hexToLinearRgb(0xa5bcd6), hexToLinearRgb(0xf5efc6), h / 0.35);
    }
    if (h < 0.72) {
      return mixRgb(hexToLinearRgb(0xf5efc6), hexToLinearRgb(0x6e3a2f), (h - 0.35) / 0.37);
    }
    return mixRgb(hexToLinearRgb(0x6e3a2f), hexToLinearRgb(0x4d0e12), (h - 0.72) / 0.28);
  }

  if (viewMode === 'temperature') {
    return temp < 0.5
      ? mixRgb(hexToLinearRgb(0x3a6496), hexToLinearRgb(0xf5efc6), temp * 2)
      : mixRgb(hexToLinearRgb(0xf5efc6), hexToLinearRgb(0x8a1c22), (temp - 0.5) * 2);
  }

  if (viewMode === 'moisture') {
    return moisture < 0.5
      ? mixRgb(hexToLinearRgb(0x9e7448), hexToLinearRgb(0xf5efc6), moisture * 2)
      : mixRgb(hexToLinearRgb(0xf5efc6), hexToLinearRgb(0x2c648f), (moisture - 0.5) * 2);
  }

  if (viewMode === 'wireframe') {
    return height <= seaLevel ? hexToLinearRgb(0x54687d) : hexToLinearRgb(0xf5efc6);
  }

  const aboveSea = Math.max(0, (height - seaLevel) / Math.max(0.01, 1 - seaLevel));

  if (style === 'mineral') {
    if (biomeId === BIOME_IDS.INLAND_LAKE) return MINERAL.lake;
    if (height <= seaLevel) {
      return mixRgb(MINERAL.deepBed, MINERAL.shallowBed, height / Math.max(0.01, seaLevel));
    }
    let base = mixRgb(MINERAL.sand, MINERAL.lowland, smoothstep(0.01, 0.08, aboveSea));
    base = mixRgb(base, MINERAL.midland, smoothstep(0.14, 0.44, aboveSea));
    base = mixRgb(base, MINERAL.highland, smoothstep(0.42, 0.74, aboveSea));
    base = mixRgb(base, MINERAL.peak, smoothstep(0.72, 0.94, aboveSea) * (1 - smoothstep(0.32, 0.6, slope)));
    // Exposed dark cliff striations on steep slopes
    base = mixRgb(base, MINERAL.cliff, smoothstep(0.22, 0.54, slope) * 0.78);
    return base;
  }

  if (style === 'cartographic') {
    if (biomeId === BIOME_IDS.INLAND_LAKE) return CARTO.lake;
    if (height <= seaLevel) {
      return mixRgb(CARTO.deepBed, CARTO.shallowBed, height / Math.max(0.01, seaLevel));
    }
    let base = mixRgb(CARTO.coast, CARTO.mid, smoothstep(0.02, 0.25, aboveSea));
    base = mixRgb(base, CARTO.ridge, smoothstep(0.25, 0.68, aboveSea));
    base = mixRgb(base, CARTO.peak, smoothstep(0.65, 0.95, aboveSea));
    return base;
  }

  // 'natural' — continuous, physically motivated geological & climate shading (zero blocky bands!)
  if (biomeId === BIOME_IDS.INLAND_LAKE) {
    return NATURAL.lakeWater;
  }

  if (height <= seaLevel) {
    const shelf = smoothstep(0.25, 1.0, height / Math.max(0.01, seaLevel));
    const bed = mixRgb(NATURAL.deepBed, NATURAL.shallowBed, shelf);
    return mixRgb(bed, NATURAL.wetSand, smoothstep(0.84, 1.0, height / Math.max(0.01, seaLevel)));
  }

  // 1. Continuous climate-driven vegetation cover (arid -> savanna -> meadow -> forest -> tropical)
  const warmFactor = smoothstep(0.35, 0.78, temp);
  const dryColor = mixRgb(NATURAL.tundra, NATURAL.desert, warmFactor);
  const midMoistColor = mixRgb(NATURAL.tundra, NATURAL.savanna, warmFactor);
  const lushColor = mixRgb(NATURAL.temperateForest, NATURAL.tropicalForest, warmFactor);

  let foliage = mixRgb(dryColor, midMoistColor, smoothstep(0.18, 0.42, moisture));
  foliage = mixRgb(foliage, NATURAL.meadow, smoothstep(0.34, 0.56, moisture) * 0.65);
  foliage = mixRgb(foliage, lushColor, smoothstep(0.5, 0.78, moisture));

  // Subtle cold-latitude tundra fade
  foliage = mixRgb(NATURAL.tundra, foliage, smoothstep(0.14, 0.34, temp));

  // Subtle organic ground variation so wide plains never look like flat green plastic
  const varShift = (microVar - 0.5) * 0.055;
  let surface: RGB = [
    clamp01(foliage[0] + varShift),
    clamp01(foliage[1] + varShift * 0.85),
    clamp01(foliage[2] + varShift * 0.6),
  ];

  // 2. Smooth shoreline beach transition (damp sand near water -> dry sand -> inland vegetation)
  const beachMask = 1 - smoothstep(0.012, 0.068, aboveSea);
  const beachColor = mixRgb(NATURAL.wetSand, NATURAL.drySand, smoothstep(0.0, 0.035, aboveSea));
  // Steep rocky coastlines stay rocky instead of sandy beaches
  surface = mixRgb(surface, beachColor, beachMask * (1 - smoothstep(0.18, 0.36, slope)));

  // 3. Elevation rock transition (timberline -> scree -> alpine granite)
  const alpineRockMask = smoothstep(0.38, 0.68, aboveSea);
  const rockTone = mixRgb(NATURAL.screeRock, NATURAL.alpineRock, smoothstep(0.45, 0.82, aboveSea));
  surface = mixRgb(surface, rockTone, alpineRockMask * 0.85);

  // 4. Steep slope cliff exposure (exposed dark basalt cliffs slice through forests & snow naturally!)
  const cliffMask = smoothstep(0.14, 0.42, slope);
  const cliffColor = mixRgb(NATURAL.screeRock, NATURAL.darkBasalt, smoothstep(0.22, 0.52, slope));
  surface = mixRgb(surface, cliffColor, cliffMask * 0.92);

  // 5. Realistic snow accumulation: requires cold temperature OR high cold peaks, and slides off sheer cliffs!
  const snowAltitude = smoothstep(0.54, 0.8, aboveSea) * (1 - smoothstep(0.32, 0.56, temp));
  const polarSnow = smoothstep(0.18, 0.46, aboveSea) * (1 - smoothstep(0.12, 0.28, temp));
  const snowHold = 1 - smoothstep(0.26, 0.54, slope); // snow settles on ridges/valleys, not vertical cliffs
  const snowFactor = clamp01(Math.max(snowAltitude, polarSnow) * snowHold);
  surface = mixRgb(surface, NATURAL.snow, snowFactor);

  return surface;
}

/**
 * Updates only the `color` vertex attribute on an existing terrain BufferGeometry
 * so switching viewMode or terrainMaterialStyle is instantaneous.
 */
export function recolorTerrainGeometry(
  geometry: THREE.BufferGeometry,
  data: GeneratedWorldData,
  config: WorldConfig
): void {
  const res = data.resolution;
  const vertexCount = res * res;
  const existing = geometry.getAttribute('color') as THREE.BufferAttribute | undefined;
  const colors =
    existing && existing.count === vertexCount
      ? (existing.array as Float32Array)
      : new Float32Array(vertexCount * 3);

  const normalAttr = geometry.getAttribute('normal') as THREE.BufferAttribute | undefined;
  const { viewMode, terrainMaterialStyle } = config.rendering;
  const seaLevel = config.water.seaLevel;

  for (let i = 0; i < vertexCount; i += 1) {
    const h = data.heightmap[i] ?? 0;
    const ny = normalAttr ? normalAttr.getY(i) : 1;
    const slope = Math.max(0, Math.min(1, 1 - ny));
    const biomeId = data.biomeMap[i] ?? BIOME_IDS.GRASSLAND;
    const temp = data.temperatureMap[i] ?? 0.5;
    const moist = data.moistureMap[i] ?? 0.5;

    // Deterministic smooth micro-variation from spatial coordinates & moisture
    const x = i % res;
    const y = Math.floor(i / res);
    const microVar =
      0.5 + 0.5 * Math.sin(x * 0.29 + y * 0.17 + moist * 6.28) * Math.cos(y * 0.23 - x * 0.13);

    const rgb = computeVertexColor(
      viewMode,
      terrainMaterialStyle,
      h,
      seaLevel,
      slope,
      biomeId,
      temp,
      moist,
      microVar
    );

    const cIdx = i * 3;
    colors[cIdx] = rgb[0];
    colors[cIdx + 1] = rgb[1];
    colors[cIdx + 2] = rgb[2];
  }

  if (existing && existing.count === vertexCount) {
    existing.needsUpdate = true;
  } else {
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  }
}

/**
 * Constructs a centered, indexed Three.js BufferGeometry from GeneratedWorldData.
 */
export function buildTerrainGeometry(
  data: GeneratedWorldData,
  config: WorldConfig
): THREE.BufferGeometry {
  const res = data.resolution;
  const vertexCount = res * res;
  const positions = new Float32Array(vertexCount * 3);
  const uvs = new Float32Array(vertexCount * 2);

  const halfSpan = TERRAIN_WORLD_SPAN * 0.5;
  const verticalScale = getVerticalScale(config.terrain.elevationScale);
  const invResMinus1 = 1 / (res - 1);

  for (let y = 0; y < res; y += 1) {
    const v = y * invResMinus1;
    const wz = (v - 0.5) * TERRAIN_WORLD_SPAN;
    const rowOffset = y * res;

    for (let x = 0; x < res; x += 1) {
      const u = x * invResMinus1;
      const wx = u * TERRAIN_WORLD_SPAN - halfSpan;
      const idx = rowOffset + x;
      const elev = data.heightmap[idx] ?? 0;

      const pIdx = idx * 3;
      positions[pIdx] = wx;
      positions[pIdx + 1] = elev * verticalScale;
      positions[pIdx + 2] = wz;

      const uvIdx = idx * 2;
      uvs[uvIdx] = u;
      uvs[uvIdx + 1] = v;
    }
  }

  const quadCount = (res - 1) * (res - 1);
  const indexCount = quadCount * 6;
  const indices =
    vertexCount > 65535 ? new Uint32Array(indexCount) : new Uint16Array(indexCount);

  let ptr = 0;
  for (let y = 0; y < res - 1; y += 1) {
    const row = y * res;
    const nextRow = (y + 1) * res;
    for (let x = 0; x < res - 1; x += 1) {
      const a = row + x;
      const b = row + x + 1;
      const c = nextRow + x;
      const d = nextRow + x + 1;

      indices[ptr++] = a;
      indices[ptr++] = c;
      indices[ptr++] = b;

      indices[ptr++] = b;
      indices[ptr++] = c;
      indices[ptr++] = d;
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();

  recolorTerrainGeometry(geometry, data, config);
  return geometry;
}
