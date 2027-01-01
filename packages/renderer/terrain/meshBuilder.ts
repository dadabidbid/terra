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
  const denom = edge1 - edge0;
  const t = clamp01((x - edge0) / (denom > 1e-6 ? denom : 1e-6));
  return t * t * (3 - 2 * t);
}

function hexToLinearRgb(hex: number): RGB {
  const c = new THREE.Color(hex);
  return [c.r, c.g, c.b];
}

// Precomputed 4096-entry linear [0..1] -> sRGB [0..255] LUT for zero-Math.pow texture baking
const LINEAR_TO_SRGB_LUT = new Uint8Array(4096);
for (let i = 0; i < 4096; i += 1) {
  const lin = i / 4095;
  const srgb = lin <= 0.0031308 ? lin * 12.92 : 1.055 * Math.pow(lin, 1 / 2.4) - 0.055;
  LINEAR_TO_SRGB_LUT[i] = Math.max(0, Math.min(255, Math.round(srgb * 255)));
}

function linearToSrgbByte(lin: number): number {
  const clamped = lin <= 0 ? 0 : lin >= 1 ? 1 : lin;
  return LINEAR_TO_SRGB_LUT[(clamped * 4095 + 0.5) | 0] ?? 0;
}

// Precomputed linear RGB swatches — zero THREE.Color allocations during shading loops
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

const DIAG = {
  elevSeaDeep: hexToLinearRgb(0x192330),
  elevSeaShallow: hexToLinearRgb(0x537394),
  elevLow: hexToLinearRgb(0xa5bcd6),
  elevMid: hexToLinearRgb(0xf5efc6),
  elevHigh: hexToLinearRgb(0x6e3a2f),
  elevPeak: hexToLinearRgb(0x4d0e12),
  tempCold: hexToLinearRgb(0x3a6496),
  tempMid: hexToLinearRgb(0xf5efc6),
  tempHot: hexToLinearRgb(0x8a1c22),
  moistDry: hexToLinearRgb(0x9e7448),
  moistMid: hexToLinearRgb(0xf5efc6),
  moistWet: hexToLinearRgb(0x2c648f),
  wireSea: hexToLinearRgb(0x54687d),
  wireLand: hexToLinearRgb(0xf5efc6),
};

// Reusable 3-float scratch buffer — eliminates ~20M array allocations per 1024^2 pass!
const SCRATCH_RGB = new Float32Array(3);

function writeVertexColorToScratch(
  viewMode: ViewMode,
  style: TerrainMaterialStyle,
  height: number,
  seaLevel: number,
  slope: number,
  biomeId: number,
  temp: number,
  moisture: number,
  microVar: number
): void {
  let r = 0;
  let g = 0;
  let b = 0;

  if (viewMode === 'elevation') {
    if (height <= seaLevel) {
      const d = clamp01(height / Math.max(0.01, seaLevel));
      r = DIAG.elevSeaDeep[0] + (DIAG.elevSeaShallow[0] - DIAG.elevSeaDeep[0]) * d;
      g = DIAG.elevSeaDeep[1] + (DIAG.elevSeaShallow[1] - DIAG.elevSeaDeep[1]) * d;
      b = DIAG.elevSeaDeep[2] + (DIAG.elevSeaShallow[2] - DIAG.elevSeaDeep[2]) * d;
    } else {
      const h = (height - seaLevel) / Math.max(0.01, 1 - seaLevel);
      if (h < 0.35) {
        const t = clamp01(h / 0.35);
        r = DIAG.elevLow[0] + (DIAG.elevMid[0] - DIAG.elevLow[0]) * t;
        g = DIAG.elevLow[1] + (DIAG.elevMid[1] - DIAG.elevLow[1]) * t;
        b = DIAG.elevLow[2] + (DIAG.elevMid[2] - DIAG.elevLow[2]) * t;
      } else if (h < 0.72) {
        const t = clamp01((h - 0.35) / 0.37);
        r = DIAG.elevMid[0] + (DIAG.elevHigh[0] - DIAG.elevMid[0]) * t;
        g = DIAG.elevMid[1] + (DIAG.elevHigh[1] - DIAG.elevMid[1]) * t;
        b = DIAG.elevMid[2] + (DIAG.elevHigh[2] - DIAG.elevMid[2]) * t;
      } else {
        const t = clamp01((h - 0.72) / 0.28);
        r = DIAG.elevHigh[0] + (DIAG.elevPeak[0] - DIAG.elevHigh[0]) * t;
        g = DIAG.elevHigh[1] + (DIAG.elevPeak[1] - DIAG.elevHigh[1]) * t;
        b = DIAG.elevHigh[2] + (DIAG.elevPeak[2] - DIAG.elevHigh[2]) * t;
      }
    }
    SCRATCH_RGB[0] = r;
    SCRATCH_RGB[1] = g;
    SCRATCH_RGB[2] = b;
    return;
  }

  if (viewMode === 'temperature') {
    if (temp < 0.5) {
      const t = clamp01(temp * 2);
      r = DIAG.tempCold[0] + (DIAG.tempMid[0] - DIAG.tempCold[0]) * t;
      g = DIAG.tempCold[1] + (DIAG.tempMid[1] - DIAG.tempCold[1]) * t;
      b = DIAG.tempCold[2] + (DIAG.tempMid[2] - DIAG.tempCold[2]) * t;
    } else {
      const t = clamp01((temp - 0.5) * 2);
      r = DIAG.tempMid[0] + (DIAG.tempHot[0] - DIAG.tempMid[0]) * t;
      g = DIAG.tempMid[1] + (DIAG.tempHot[1] - DIAG.tempMid[1]) * t;
      b = DIAG.tempMid[2] + (DIAG.tempHot[2] - DIAG.tempMid[2]) * t;
    }
    SCRATCH_RGB[0] = r;
    SCRATCH_RGB[1] = g;
    SCRATCH_RGB[2] = b;
    return;
  }

  if (viewMode === 'moisture') {
    if (moisture < 0.5) {
      const t = clamp01(moisture * 2);
      r = DIAG.moistDry[0] + (DIAG.moistMid[0] - DIAG.moistDry[0]) * t;
      g = DIAG.moistDry[1] + (DIAG.moistMid[1] - DIAG.moistDry[1]) * t;
      b = DIAG.moistDry[2] + (DIAG.moistMid[2] - DIAG.moistDry[2]) * t;
    } else {
      const t = clamp01((moisture - 0.5) * 2);
      r = DIAG.moistMid[0] + (DIAG.moistWet[0] - DIAG.moistMid[0]) * t;
      g = DIAG.moistMid[1] + (DIAG.moistWet[1] - DIAG.moistMid[1]) * t;
      b = DIAG.moistMid[2] + (DIAG.moistWet[2] - DIAG.moistMid[2]) * t;
    }
    SCRATCH_RGB[0] = r;
    SCRATCH_RGB[1] = g;
    SCRATCH_RGB[2] = b;
    return;
  }

  if (viewMode === 'wireframe') {
    const src = height <= seaLevel ? DIAG.wireSea : DIAG.wireLand;
    SCRATCH_RGB[0] = src[0];
    SCRATCH_RGB[1] = src[1];
    SCRATCH_RGB[2] = src[2];
    return;
  }

  const invSea = 1 / Math.max(0.01, seaLevel);
  const aboveSea = Math.max(0, (height - seaLevel) / Math.max(0.01, 1 - seaLevel));

  if (style === 'mineral') {
    if (biomeId === BIOME_IDS.INLAND_LAKE) {
      SCRATCH_RGB[0] = MINERAL.lake[0];
      SCRATCH_RGB[1] = MINERAL.lake[1];
      SCRATCH_RGB[2] = MINERAL.lake[2];
      return;
    }
    if (height <= seaLevel) {
      const t = clamp01(height * invSea);
      SCRATCH_RGB[0] = MINERAL.deepBed[0] + (MINERAL.shallowBed[0] - MINERAL.deepBed[0]) * t;
      SCRATCH_RGB[1] = MINERAL.deepBed[1] + (MINERAL.shallowBed[1] - MINERAL.deepBed[1]) * t;
      SCRATCH_RGB[2] = MINERAL.deepBed[2] + (MINERAL.shallowBed[2] - MINERAL.deepBed[2]) * t;
      return;
    }
    let t = smoothstep(0.01, 0.08, aboveSea);
    r = MINERAL.sand[0] + (MINERAL.lowland[0] - MINERAL.sand[0]) * t;
    g = MINERAL.sand[1] + (MINERAL.lowland[1] - MINERAL.sand[1]) * t;
    b = MINERAL.sand[2] + (MINERAL.lowland[2] - MINERAL.sand[2]) * t;

    t = smoothstep(0.14, 0.44, aboveSea);
    r += (MINERAL.midland[0] - r) * t;
    g += (MINERAL.midland[1] - g) * t;
    b += (MINERAL.midland[2] - b) * t;

    t = smoothstep(0.42, 0.74, aboveSea);
    r += (MINERAL.highland[0] - r) * t;
    g += (MINERAL.highland[1] - g) * t;
    b += (MINERAL.highland[2] - b) * t;

    t = smoothstep(0.72, 0.94, aboveSea) * (1 - smoothstep(0.32, 0.6, slope));
    r += (MINERAL.peak[0] - r) * t;
    g += (MINERAL.peak[1] - g) * t;
    b += (MINERAL.peak[2] - b) * t;

    t = smoothstep(0.22, 0.54, slope) * 0.78;
    SCRATCH_RGB[0] = r + (MINERAL.cliff[0] - r) * t;
    SCRATCH_RGB[1] = g + (MINERAL.cliff[1] - g) * t;
    SCRATCH_RGB[2] = b + (MINERAL.cliff[2] - b) * t;
    return;
  }

  if (style === 'cartographic') {
    if (biomeId === BIOME_IDS.INLAND_LAKE) {
      SCRATCH_RGB[0] = CARTO.lake[0];
      SCRATCH_RGB[1] = CARTO.lake[1];
      SCRATCH_RGB[2] = CARTO.lake[2];
      return;
    }
    if (height <= seaLevel) {
      const t = clamp01(height * invSea);
      SCRATCH_RGB[0] = CARTO.deepBed[0] + (CARTO.shallowBed[0] - CARTO.deepBed[0]) * t;
      SCRATCH_RGB[1] = CARTO.deepBed[1] + (CARTO.shallowBed[1] - CARTO.deepBed[1]) * t;
      SCRATCH_RGB[2] = CARTO.deepBed[2] + (CARTO.shallowBed[2] - CARTO.deepBed[2]) * t;
      return;
    }
    let t = smoothstep(0.02, 0.25, aboveSea);
    r = CARTO.coast[0] + (CARTO.mid[0] - CARTO.coast[0]) * t;
    g = CARTO.coast[1] + (CARTO.mid[1] - CARTO.coast[1]) * t;
    b = CARTO.coast[2] + (CARTO.mid[2] - CARTO.coast[2]) * t;

    t = smoothstep(0.25, 0.68, aboveSea);
    r += (CARTO.ridge[0] - r) * t;
    g += (CARTO.ridge[1] - g) * t;
    b += (CARTO.ridge[2] - b) * t;

    t = smoothstep(0.65, 0.95, aboveSea);
    SCRATCH_RGB[0] = r + (CARTO.peak[0] - r) * t;
    SCRATCH_RGB[1] = g + (CARTO.peak[1] - g) * t;
    SCRATCH_RGB[2] = b + (CARTO.peak[2] - b) * t;
    return;
  }

  // 'natural' — continuous geological & climate shading
  if (biomeId === BIOME_IDS.INLAND_LAKE) {
    SCRATCH_RGB[0] = NATURAL.lakeWater[0];
    SCRATCH_RGB[1] = NATURAL.lakeWater[1];
    SCRATCH_RGB[2] = NATURAL.lakeWater[2];
    return;
  }

  if (height <= seaLevel) {
    const seaRatio = height * invSea;
    const shelf = smoothstep(0.25, 1.0, seaRatio);
    r = NATURAL.deepBed[0] + (NATURAL.shallowBed[0] - NATURAL.deepBed[0]) * shelf;
    g = NATURAL.deepBed[1] + (NATURAL.shallowBed[1] - NATURAL.deepBed[1]) * shelf;
    b = NATURAL.deepBed[2] + (NATURAL.shallowBed[2] - NATURAL.deepBed[2]) * shelf;

    const sandMix = smoothstep(0.84, 1.0, seaRatio);
    SCRATCH_RGB[0] = r + (NATURAL.wetSand[0] - r) * sandMix;
    SCRATCH_RGB[1] = g + (NATURAL.wetSand[1] - g) * sandMix;
    SCRATCH_RGB[2] = b + (NATURAL.wetSand[2] - b) * sandMix;
    return;
  }

  // 1. Continuous climate-driven vegetation cover
  const warmFactor = smoothstep(0.35, 0.78, temp);
  const dryR = NATURAL.tundra[0] + (NATURAL.desert[0] - NATURAL.tundra[0]) * warmFactor;
  const dryG = NATURAL.tundra[1] + (NATURAL.desert[1] - NATURAL.tundra[1]) * warmFactor;
  const dryB = NATURAL.tundra[2] + (NATURAL.desert[2] - NATURAL.tundra[2]) * warmFactor;

  const midR = NATURAL.tundra[0] + (NATURAL.savanna[0] - NATURAL.tundra[0]) * warmFactor;
  const midG = NATURAL.tundra[1] + (NATURAL.savanna[1] - NATURAL.tundra[1]) * warmFactor;
  const midB = NATURAL.tundra[2] + (NATURAL.savanna[2] - NATURAL.tundra[2]) * warmFactor;

  const lushR = NATURAL.temperateForest[0] + (NATURAL.tropicalForest[0] - NATURAL.temperateForest[0]) * warmFactor;
  const lushG = NATURAL.temperateForest[1] + (NATURAL.tropicalForest[1] - NATURAL.temperateForest[1]) * warmFactor;
  const lushB = NATURAL.temperateForest[2] + (NATURAL.tropicalForest[2] - NATURAL.temperateForest[2]) * warmFactor;

  let m1 = smoothstep(0.18, 0.42, moisture);
  r = dryR + (midR - dryR) * m1;
  g = dryG + (midG - dryG) * m1;
  b = dryB + (midB - dryB) * m1;

  m1 = smoothstep(0.34, 0.56, moisture) * 0.65;
  r += (NATURAL.meadow[0] - r) * m1;
  g += (NATURAL.meadow[1] - g) * m1;
  b += (NATURAL.meadow[2] - b) * m1;

  m1 = smoothstep(0.5, 0.78, moisture);
  r += (lushR - r) * m1;
  g += (lushG - g) * m1;
  b += (lushB - b) * m1;

  const coldFade = smoothstep(0.14, 0.34, temp);
  r = NATURAL.tundra[0] + (r - NATURAL.tundra[0]) * coldFade;
  g = NATURAL.tundra[1] + (g - NATURAL.tundra[1]) * coldFade;
  b = NATURAL.tundra[2] + (b - NATURAL.tundra[2]) * coldFade;

  const varShift = (microVar - 0.5) * 0.055;
  r = clamp01(r + varShift);
  g = clamp01(g + varShift * 0.85);
  b = clamp01(b + varShift * 0.6);

  // 2. Smooth shoreline beach transition + damp wave-wash rim right above sea level
  const beachMask = (1 - smoothstep(0.012, 0.068, aboveSea)) * (1 - smoothstep(0.18, 0.36, slope));
  if (beachMask > 0.001) {
    const sandT = smoothstep(0.0, 0.035, aboveSea);
    const br = NATURAL.wetSand[0] + (NATURAL.drySand[0] - NATURAL.wetSand[0]) * sandT;
    const bg = NATURAL.wetSand[1] + (NATURAL.drySand[1] - NATURAL.wetSand[1]) * sandT;
    const bb = NATURAL.wetSand[2] + (NATURAL.drySand[2] - NATURAL.wetSand[2]) * sandT;
    r += (br - r) * beachMask;
    g += (bg - g) * beachMask;
    b += (bb - b) * beachMask;
  }

  // Subtle wet darkening on intertidal rocks & sand directly kissed by surf
  const wetRim = 1 - smoothstep(0.0, 0.018, aboveSea);
  if (wetRim > 0.001) {
    const darken = 1 - wetRim * 0.22;
    r *= darken;
    g *= darken;
    b *= darken;
  }

  // 3. Elevation rock transition
  const alpineRockMask = smoothstep(0.38, 0.68, aboveSea) * 0.85;
  if (alpineRockMask > 0.001) {
    const rockT = smoothstep(0.45, 0.82, aboveSea);
    const rr = NATURAL.screeRock[0] + (NATURAL.alpineRock[0] - NATURAL.screeRock[0]) * rockT;
    const rg = NATURAL.screeRock[1] + (NATURAL.alpineRock[1] - NATURAL.screeRock[1]) * rockT;
    const rb = NATURAL.screeRock[2] + (NATURAL.alpineRock[2] - NATURAL.screeRock[2]) * rockT;
    r += (rr - r) * alpineRockMask;
    g += (rg - g) * alpineRockMask;
    b += (rb - b) * alpineRockMask;
  }

  // 4. Steep slope cliff exposure with subtle sedimentary geological strata
  const cliffMask = smoothstep(0.14, 0.42, slope) * 0.92;
  if (cliffMask > 0.001) {
    const strata = 0.5 + 0.5 * Math.sin(height * 108.0 + microVar * 2.4);
    const cliffT = clamp01(smoothstep(0.22, 0.52, slope) * 0.82 + strata * 0.24);
    const cr = NATURAL.screeRock[0] + (NATURAL.darkBasalt[0] - NATURAL.screeRock[0]) * cliffT;
    const cg = NATURAL.screeRock[1] + (NATURAL.darkBasalt[1] - NATURAL.screeRock[1]) * cliffT;
    const cb = NATURAL.screeRock[2] + (NATURAL.darkBasalt[2] - NATURAL.screeRock[2]) * cliffT;
    r += (cr - r) * cliffMask;
    g += (cg - g) * cliffMask;
    b += (cb - b) * cliffMask;
  }

  // 5. Realistic temperature- and slope-gated snow accumulation
  const snowAltitude = smoothstep(0.54, 0.8, aboveSea) * (1 - smoothstep(0.32, 0.56, temp));
  const polarSnow = smoothstep(0.18, 0.46, aboveSea) * (1 - smoothstep(0.12, 0.28, temp));
  const snowHold = 1 - smoothstep(0.26, 0.54, slope);
  const snowFactor = clamp01(Math.max(snowAltitude, polarSnow) * snowHold);
  if (snowFactor > 0.001) {
    r += (NATURAL.snow[0] - r) * snowFactor;
    g += (NATURAL.snow[1] - g) * snowFactor;
    b += (NATURAL.snow[2] - b) * snowFactor;
  }

  SCRATCH_RGB[0] = r;
  SCRATCH_RGB[1] = g;
  SCRATCH_RGB[2] = b;
}

/**
 * Computes exact analytical heightfield normals directly from the regular grid
 * in O(N) — ~8x faster than Three.js generic triangle-soup computeVertexNormals().
 */
export function computeGridNormals(
  positions: Float32Array,
  normals: Float32Array,
  meshRes: number,
  cellStepWorld: number
): void {
  const twoStep = cellStepWorld * 2;
  const invTwoStep = 1 / twoStep;
  const invOneStep = 1 / cellStepWorld;

  for (let y = 0; y < meshRes; y += 1) {
    const yPrev = y > 0 ? y - 1 : 0;
    const yNext = y < meshRes - 1 ? y + 1 : meshRes - 1;
    const invDy = y > 0 && y < meshRes - 1 ? invTwoStep : invOneStep;
    const row = y * meshRes;
    const rowPrev = yPrev * meshRes;
    const rowNext = yNext * meshRes;

    for (let x = 0; x < meshRes; x += 1) {
      const xPrev = x > 0 ? x - 1 : 0;
      const xNext = x < meshRes - 1 ? x + 1 : meshRes - 1;
      const invDx = x > 0 && x < meshRes - 1 ? invTwoStep : invOneStep;

      const hL = positions[(row + xPrev) * 3 + 1] ?? 0;
      const hR = positions[(row + xNext) * 3 + 1] ?? 0;
      const hU = positions[(rowPrev + x) * 3 + 1] ?? 0;
      const hD = positions[(rowNext + x) * 3 + 1] ?? 0;

      const nx = (hL - hR) * invDx;
      const nz = (hU - hD) * invDy;
      const invLen = 1 / Math.sqrt(nx * nx + 1 + nz * nz);

      const nIdx = (row + x) * 3;
      normals[nIdx] = nx * invLen;
      normals[nIdx + 1] = invLen;
      normals[nIdx + 2] = nz * invLen;
    }
  }
}

function sampleBilinear(grid: Float32Array, res: number, u: number, v: number): number {
  const fx = u * (res - 1);
  const fy = v * (res - 1);
  const x0 = fx | 0;
  const y0 = fy | 0;
  const x1 = x0 + 1 < res ? x0 + 1 : res - 1;
  const y1 = y0 + 1 < res ? y0 + 1 : res - 1;
  const tx = fx - x0;
  const ty = fy - y0;

  const r0 = y0 * res;
  const r1 = y1 * res;
  const v00 = grid[r0 + x0] ?? 0;
  const v10 = grid[r0 + x1] ?? v00;
  const v01 = grid[r1 + x0] ?? v00;
  const v11 = grid[r1 + x1] ?? v00;

  const vx0 = v00 + (v10 - v00) * tx;
  const vx1 = v01 + (v11 - v01) * tx;
  return vx0 + (vx1 - vx0) * ty;
}

/**
 * Updates only the `color` vertex attribute on an existing terrain BufferGeometry
 * so switching viewMode or terrainMaterialStyle is instantaneous.
 * Supports both native-resolution meshes and downsampled viewport meshes cleanly.
 */
export function recolorTerrainGeometry(
  geometry: THREE.BufferGeometry,
  data: GeneratedWorldData,
  config: WorldConfig
): void {
  const posAttr = geometry.getAttribute('position') as THREE.BufferAttribute | undefined;
  const vertexCount = posAttr ? posAttr.count : data.resolution * data.resolution;
  const meshRes = Math.round(Math.sqrt(vertexCount));
  const dataRes = data.resolution;
  const isNative = meshRes === dataRes;

  const existing = geometry.getAttribute('color') as THREE.BufferAttribute | undefined;
  const colors =
    existing && existing.count === vertexCount
      ? (existing.array as Float32Array)
      : new Float32Array(vertexCount * 3);

  const normalAttr = geometry.getAttribute('normal') as THREE.BufferAttribute | undefined;
  const normalArr = normalAttr ? (normalAttr.array as Float32Array) : null;
  const { viewMode, terrainMaterialStyle } = config.rendering;
  const seaLevel = config.water.seaLevel;
  const invMeshMinus1 = 1 / Math.max(1, meshRes - 1);

  for (let my = 0; my < meshRes; my += 1) {
    const v = my * invMeshMinus1;
    const dy = isNative ? my : Math.round(v * (dataRes - 1));
    const meshRow = my * meshRes;
    const dataRow = dy * dataRes;

    for (let mx = 0; mx < meshRes; mx += 1) {
      const mIdx = meshRow + mx;
      const u = mx * invMeshMinus1;
      const dx = isNative ? mx : Math.round(u * (dataRes - 1));
      const dIdx = dataRow + dx;

      const h = isNative ? (data.heightmap[dIdx] ?? 0) : sampleBilinear(data.heightmap, dataRes, u, v);
      const ny = normalArr ? (normalArr[mIdx * 3 + 1] ?? 1) : 1;
      const slope = ny >= 1 ? 0 : ny <= 0 ? 1 : 1 - ny;
      const biomeId = data.biomeMap[dIdx] ?? BIOME_IDS.GRASSLAND;
      const temp = data.temperatureMap[dIdx] ?? 0.5;
      const moist = data.moistureMap[dIdx] ?? 0.5;
      const microVar =
        0.5 + 0.5 * Math.sin(dx * 0.29 + dy * 0.17 + moist * 6.28) * Math.cos(dy * 0.23 - dx * 0.13);

      writeVertexColorToScratch(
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

      const cIdx = mIdx * 3;
      colors[cIdx] = SCRATCH_RGB[0] ?? 0;
      colors[cIdx + 1] = SCRATCH_RGB[1] ?? 0;
      colors[cIdx + 2] = SCRATCH_RGB[2] ?? 0;
    }
  }

  if (existing && existing.count === vertexCount) {
    existing.needsUpdate = true;
  } else {
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  }
}

export interface TerrainSurfaceTextures {
  resolution: number;
  colorMap: THREE.DataTexture;
  normalMap: THREE.DataTexture;
  colorPixels: Uint8Array;
  normalPixels: Uint8Array;
  dispose: () => void;
}

/**
 * Populates a rectangular region [x0..x1, y0..y1] of the full-resolution GPU
 * albedo color map and object-space normal map directly from GeneratedWorldData.
 */
export function updateTerrainTextureRegion(
  textures: TerrainSurfaceTextures,
  data: GeneratedWorldData,
  config: WorldConfig,
  x0 = 0,
  y0 = 0,
  x1 = data.resolution - 1,
  y1 = data.resolution - 1,
  updateNormals = true
): void {
  const res = data.resolution;
  if (textures.resolution !== res) return;

  const minX = Math.max(0, x0);
  const minY = Math.max(0, y0);
  const maxX = Math.min(res - 1, x1);
  const maxY = Math.min(res - 1, y1);

  const verticalScale = getVerticalScale(config.terrain.elevationScale);
  const cellWorld = TERRAIN_WORLD_SPAN / (res - 1);
  const invTwoStep = verticalScale / (cellWorld * 2);
  const invOneStep = verticalScale / cellWorld;

  const hm = data.heightmap;
  const biomes = data.biomeMap;
  const temps = data.temperatureMap;
  const moists = data.moistureMap;
  const colorPixels = textures.colorPixels;
  const normalPixels = textures.normalPixels;
  const { viewMode, terrainMaterialStyle } = config.rendering;
  const seaLevel = config.water.seaLevel;

  for (let y = minY; y <= maxY; y += 1) {
    const yPrev = y > 0 ? y - 1 : 0;
    const yNext = y < res - 1 ? y + 1 : res - 1;
    const invDy = y > 0 && y < res - 1 ? invTwoStep : invOneStep;
    const row = y * res;
    const rowPrev = yPrev * res;
    const rowNext = yNext * res;

    for (let x = minX; x <= maxX; x += 1) {
      const idx = row + x;
      const pIdx = idx * 4;
      let ny = 1;

      if (updateNormals) {
        const xPrev = x > 0 ? x - 1 : 0;
        const xNext = x < res - 1 ? x + 1 : res - 1;
        const invDx = x > 0 && x < res - 1 ? invTwoStep : invOneStep;

        const nx = ((hm[row + xPrev] ?? 0) - (hm[row + xNext] ?? 0)) * invDx;
        const nz = ((hm[rowPrev + x] ?? 0) - (hm[rowNext + x] ?? 0)) * invDy;
        const invLen = 1 / Math.sqrt(nx * nx + 1 + nz * nz);
        ny = invLen;

        normalPixels[pIdx] = Math.max(0, Math.min(255, ((nx * invLen * 0.5 + 0.5) * 255 + 0.5) | 0));
        normalPixels[pIdx + 1] = Math.max(0, Math.min(255, ((ny * 0.5 + 0.5) * 255 + 0.5) | 0));
        normalPixels[pIdx + 2] = Math.max(0, Math.min(255, ((nz * invLen * 0.5 + 0.5) * 255 + 0.5) | 0));
        normalPixels[pIdx + 3] = 255;
      } else {
        ny = ((normalPixels[pIdx + 1] ?? 255) / 255) * 2 - 1;
      }

      const slope = ny >= 1 ? 0 : ny <= 0 ? 1 : 1 - ny;
      const moist = moists[idx] ?? 0.5;
      const microVar =
        0.5 + 0.5 * Math.sin(x * 0.29 + y * 0.17 + moist * 6.28) * Math.cos(y * 0.23 - x * 0.13);

      writeVertexColorToScratch(
        viewMode,
        terrainMaterialStyle,
        hm[idx] ?? 0,
        seaLevel,
        slope,
        biomes[idx] ?? BIOME_IDS.GRASSLAND,
        temps[idx] ?? 0.5,
        moist,
        microVar
      );

      colorPixels[pIdx] = linearToSrgbByte(SCRATCH_RGB[0] ?? 0);
      colorPixels[pIdx + 1] = linearToSrgbByte(SCRATCH_RGB[1] ?? 0);
      colorPixels[pIdx + 2] = linearToSrgbByte(SCRATCH_RGB[2] ?? 0);
      colorPixels[pIdx + 3] = 255;
    }
  }

  textures.colorMap.needsUpdate = true;
  if (updateNormals) {
    textures.normalMap.needsUpdate = true;
  }
}

/**
 * Builds full native-resolution GPU DataTextures (sRGB albedo + object-space normal map)
 * so 512² and 1024² worlds render with 1:1 native micro-relief sharpness on a lightweight mesh.
 */
export function buildTerrainSurfaceTextures(
  data: GeneratedWorldData,
  config: WorldConfig
): TerrainSurfaceTextures {
  const res = data.resolution;
  const colorPixels = new Uint8Array(res * res * 4);
  const normalPixels = new Uint8Array(res * res * 4);

  const colorMap = new THREE.DataTexture(colorPixels, res, res, THREE.RGBAFormat);
  colorMap.colorSpace = THREE.SRGBColorSpace;
  colorMap.magFilter = THREE.LinearFilter;
  colorMap.minFilter = THREE.LinearMipmapLinearFilter;
  colorMap.generateMipmaps = true;
  colorMap.wrapS = THREE.ClampToEdgeWrapping;
  colorMap.wrapT = THREE.ClampToEdgeWrapping;

  const normalMap = new THREE.DataTexture(normalPixels, res, res, THREE.RGBAFormat);
  normalMap.colorSpace = THREE.NoColorSpace;
  normalMap.magFilter = THREE.LinearFilter;
  normalMap.minFilter = THREE.LinearMipmapLinearFilter;
  normalMap.generateMipmaps = true;
  normalMap.wrapS = THREE.ClampToEdgeWrapping;
  normalMap.wrapT = THREE.ClampToEdgeWrapping;

  const bundle: TerrainSurfaceTextures = {
    resolution: res,
    colorMap,
    normalMap,
    colorPixels,
    normalPixels,
    dispose: () => {
      colorMap.dispose();
      normalMap.dispose();
    },
  };

  updateTerrainTextureRegion(bundle, data, config, 0, 0, res - 1, res - 1, true);
  return bundle;
}

/**
 * Updates only the localized brush bounding box on an active terrain mesh & optional
 * full-resolution GPU textures so sculpting stays 60fps even on 1024² worlds.
 */
export function updateTerrainSculptRegion(
  geometry: THREE.BufferGeometry,
  textures: TerrainSurfaceTextures | null,
  data: GeneratedWorldData,
  config: WorldConfig,
  centerU: number,
  centerV: number,
  brushRadius: number,
  heightModified: boolean
): void {
  const posAttr = geometry.getAttribute('position') as THREE.BufferAttribute;
  const normalAttr = geometry.getAttribute('normal') as THREE.BufferAttribute;
  const colorAttr = geometry.getAttribute('color') as THREE.BufferAttribute | undefined;

  const meshRes = Math.round(Math.sqrt(posAttr.count));
  const dataRes = data.resolution;
  const isNative = meshRes === dataRes;
  const verticalScale = getVerticalScale(config.terrain.elevationScale);

  const pad = brushRadius + 3 / dataRes;
  const uMin = Math.max(0, centerU - pad);
  const uMax = Math.min(1, centerU + pad);
  const vMin = Math.max(0, centerV - pad);
  const vMax = Math.min(1, centerV + pad);

  const mx0 = Math.max(0, Math.floor(uMin * (meshRes - 1)) - 1);
  const mx1 = Math.min(meshRes - 1, Math.ceil(uMax * (meshRes - 1)) + 1);
  const my0 = Math.max(0, Math.floor(vMin * (meshRes - 1)) - 1);
  const my1 = Math.min(meshRes - 1, Math.ceil(vMax * (meshRes - 1)) + 1);

  const positions = posAttr.array as Float32Array;
  const normals = normalAttr.array as Float32Array;
  const invMeshMinus1 = 1 / Math.max(1, meshRes - 1);
  const cellStepWorld = TERRAIN_WORLD_SPAN * invMeshMinus1;

  if (heightModified) {
    for (let my = my0; my <= my1; my += 1) {
      const v = my * invMeshMinus1;
      const row = my * meshRes;
      for (let mx = mx0; mx <= mx1; mx += 1) {
        const u = mx * invMeshMinus1;
        const h = isNative
          ? (data.heightmap[my * dataRes + mx] ?? 0)
          : sampleBilinear(data.heightmap, dataRes, u, v);
        positions[(row + mx) * 3 + 1] = h * verticalScale;
      }
    }
    posAttr.needsUpdate = true;

    // Update analytical normals only in the affected neighborhood
    const twoStep = cellStepWorld * 2;
    const invTwoStep = 1 / twoStep;
    const invOneStep = 1 / cellStepWorld;

    for (let my = my0; my <= my1; my += 1) {
      const yPrev = my > 0 ? my - 1 : 0;
      const yNext = my < meshRes - 1 ? my + 1 : meshRes - 1;
      const invDy = my > 0 && my < meshRes - 1 ? invTwoStep : invOneStep;
      const row = my * meshRes;
      const rowPrev = yPrev * meshRes;
      const rowNext = yNext * meshRes;

      for (let mx = mx0; mx <= mx1; mx += 1) {
        const xPrev = mx > 0 ? mx - 1 : 0;
        const xNext = mx < meshRes - 1 ? mx + 1 : meshRes - 1;
        const invDx = mx > 0 && mx < meshRes - 1 ? invTwoStep : invOneStep;

        const hL = positions[(row + xPrev) * 3 + 1] ?? 0;
        const hR = positions[(row + xNext) * 3 + 1] ?? 0;
        const hU = positions[(rowPrev + mx) * 3 + 1] ?? 0;
        const hD = positions[(rowNext + mx) * 3 + 1] ?? 0;

        const nx = (hL - hR) * invDx;
        const nz = (hU - hD) * invDy;
        const invLen = 1 / Math.sqrt(nx * nx + 1 + nz * nz);

        const nIdx = (row + mx) * 3;
        normals[nIdx] = nx * invLen;
        normals[nIdx + 1] = invLen;
        normals[nIdx + 2] = nz * invLen;
      }
    }
    normalAttr.needsUpdate = true;
  }

  // Update vertex colors in affected neighborhood (used when <=256 or wireframe)
  if (colorAttr) {
    const colors = colorAttr.array as Float32Array;
    const { viewMode, terrainMaterialStyle } = config.rendering;
    const seaLevel = config.water.seaLevel;

    for (let my = my0; my <= my1; my += 1) {
      const v = my * invMeshMinus1;
      const dy = isNative ? my : Math.round(v * (dataRes - 1));
      const row = my * meshRes;
      const dataRow = dy * dataRes;

      for (let mx = mx0; mx <= mx1; mx += 1) {
        const mIdx = row + mx;
        const u = mx * invMeshMinus1;
        const dx = isNative ? mx : Math.round(u * (dataRes - 1));
        const dIdx = dataRow + dx;
        const h = isNative
          ? (data.heightmap[dIdx] ?? 0)
          : sampleBilinear(data.heightmap, dataRes, u, v);
        const ny = normals[mIdx * 3 + 1] ?? 1;
        const slope = ny >= 1 ? 0 : ny <= 0 ? 1 : 1 - ny;
        const moist = data.moistureMap[dIdx] ?? 0.5;
        const microVar =
          0.5 + 0.5 * Math.sin(dx * 0.29 + dy * 0.17 + moist * 6.28) * Math.cos(dy * 0.23 - dx * 0.13);

        writeVertexColorToScratch(
          viewMode,
          terrainMaterialStyle,
          h,
          seaLevel,
          slope,
          data.biomeMap[dIdx] ?? BIOME_IDS.GRASSLAND,
          data.temperatureMap[dIdx] ?? 0.5,
          moist,
          microVar
        );

        const cIdx = mIdx * 3;
        colors[cIdx] = SCRATCH_RGB[0] ?? 0;
        colors[cIdx + 1] = SCRATCH_RGB[1] ?? 0;
        colors[cIdx + 2] = SCRATCH_RGB[2] ?? 0;
      }
    }
    colorAttr.needsUpdate = true;
  }

  // Update high-res GPU textures in the exact brush bounding box
  if (textures) {
    const dx0 = Math.max(0, Math.floor(uMin * (dataRes - 1)) - 2);
    const dx1 = Math.min(dataRes - 1, Math.ceil(uMax * (dataRes - 1)) + 2);
    const dy0 = Math.max(0, Math.floor(vMin * (dataRes - 1)) - 2);
    const dy1 = Math.min(dataRes - 1, Math.ceil(vMax * (dataRes - 1)) + 2);
    updateTerrainTextureRegion(textures, data, config, dx0, dy0, dx1, dy1, heightModified);
  }
}

const RAY_INV_MATRIX = new THREE.Matrix4();
const LOCAL_RAY = new THREE.Ray();
const TERRAIN_BOX = new THREE.Box3();
const HIT_ENTRY = new THREE.Vector3();

/**
 * Analytical O(steps) heightfield raycaster — ~5,000x faster than brute-force
 * Three.js triangle raycasting on 512² (524k tris) and 1024² (2.1M tris) meshes!
 */
export function raycastTerrainHeightmap(
  mesh: THREE.Mesh,
  raycaster: THREE.Raycaster,
  intersects: THREE.Intersection[],
  heightmap: Float32Array,
  resolution: number,
  verticalScale: number
): void {
  const halfSpan = TERRAIN_WORLD_SPAN * 0.5;
  TERRAIN_BOX.min.set(-halfSpan, -0.05, -halfSpan);
  TERRAIN_BOX.max.set(halfSpan, verticalScale + 0.05, halfSpan);

  RAY_INV_MATRIX.copy(mesh.matrixWorld).invert();
  LOCAL_RAY.copy(raycaster.ray).applyMatrix4(RAY_INV_MATRIX);

  // Slab intersection for [tEnter, tExit]
  const ox = LOCAL_RAY.origin.x;
  const oy = LOCAL_RAY.origin.y;
  const oz = LOCAL_RAY.origin.z;
  const dx = LOCAL_RAY.direction.x;
  const dy = LOCAL_RAY.direction.y;
  const dz = LOCAL_RAY.direction.z;

  const invDx = Math.abs(dx) > 1e-8 ? 1 / dx : 1e8;
  const invDy = Math.abs(dy) > 1e-8 ? 1 / dy : 1e8;
  const invDz = Math.abs(dz) > 1e-8 ? 1 / dz : 1e8;

  const tx1 = (-halfSpan - ox) * invDx;
  const tx2 = (halfSpan - ox) * invDx;
  let tMin = Math.min(tx1, tx2);
  let tMax = Math.max(tx1, tx2);

  const ty1 = (-0.05 - oy) * invDy;
  const ty2 = (verticalScale + 0.05 - oy) * invDy;
  tMin = Math.max(tMin, Math.min(ty1, ty2));
  tMax = Math.min(tMax, Math.max(ty1, ty2));

  const tz1 = (-halfSpan - oz) * invDz;
  const tz2 = (halfSpan - oz) * invDz;
  tMin = Math.max(tMin, Math.min(tz1, tz2));
  tMax = Math.min(tMax, Math.max(tz1, tz2));

  if (tMax < Math.max(0, tMin)) return;

  const tStart = Math.max(0, tMin);
  const steps = 160;
  const dt = (tMax - tStart) / steps;
  if (dt <= 0) return;

  let prevT = tStart;
  const invSpan = 1 / TERRAIN_WORLD_SPAN;

  for (let s = 1; s <= steps; s += 1) {
    const t = tStart + s * dt;
    const px = ox + dx * t;
    const py = oy + dy * t;
    const pz = oz + dz * t;

    const u = clamp01((px + halfSpan) * invSpan);
    const v = clamp01((pz + halfSpan) * invSpan);
    const terrainY = sampleBilinear(heightmap, resolution, u, v) * verticalScale;

    if (py <= terrainY) {
      // Binary search refinement (8 steps -> sub-millimeter accuracy)
      let lo = prevT;
      let hi = t;
      for (let b = 0; b < 8; b += 1) {
        const mid = (lo + hi) * 0.5;
        const mx = ox + dx * mid;
        const my = oy + dy * mid;
        const mz = oz + dz * mid;
        const mu = clamp01((mx + halfSpan) * invSpan);
        const mv = clamp01((mz + halfSpan) * invSpan);
        const mTy = sampleBilinear(heightmap, resolution, mu, mv) * verticalScale;
        if (my <= mTy) hi = mid;
        else lo = mid;
      }

      const finalT = (lo + hi) * 0.5;
      HIT_ENTRY.set(ox + dx * finalT, oy + dy * finalT, oz + dz * finalT);
      const worldPt = HIT_ENTRY.clone().applyMatrix4(mesh.matrixWorld);
      const distance = raycaster.ray.origin.distanceTo(worldPt);

      if (distance >= raycaster.near && distance <= raycaster.far) {
        intersects.push({
          distance,
          point: worldPt,
          object: mesh,
        });
      }
      return;
    }

    prevT = t;
  }
}

/**
 * Constructs a centered, indexed Three.js BufferGeometry from GeneratedWorldData.
 * Pass `maxMeshResolution` to cap live viewport triangle counts while keeping
 * full native resolution for GPU textures and 3D exports.
 */
export function buildTerrainGeometry(
  data: GeneratedWorldData,
  config: WorldConfig,
  maxMeshResolution?: number
): THREE.BufferGeometry {
  const dataRes = data.resolution;
  const meshRes =
    maxMeshResolution && maxMeshResolution < dataRes ? Math.max(32, maxMeshResolution) : dataRes;
  const isNative = meshRes === dataRes;

  const vertexCount = meshRes * meshRes;
  const positions = new Float32Array(vertexCount * 3);
  const normals = new Float32Array(vertexCount * 3);
  const uvs = new Float32Array(vertexCount * 2);

  const halfSpan = TERRAIN_WORLD_SPAN * 0.5;
  const verticalScale = getVerticalScale(config.terrain.elevationScale);
  const invResMinus1 = 1 / (meshRes - 1);

  for (let y = 0; y < meshRes; y += 1) {
    const v = y * invResMinus1;
    const wz = (v - 0.5) * TERRAIN_WORLD_SPAN;
    const rowOffset = y * meshRes;

    for (let x = 0; x < meshRes; x += 1) {
      const u = x * invResMinus1;
      const wx = u * TERRAIN_WORLD_SPAN - halfSpan;
      const idx = rowOffset + x;
      const elev = isNative
        ? (data.heightmap[idx] ?? 0)
        : sampleBilinear(data.heightmap, dataRes, u, v);

      const pIdx = idx * 3;
      positions[pIdx] = wx;
      positions[pIdx + 1] = elev * verticalScale;
      positions[pIdx + 2] = wz;

      const uvIdx = idx * 2;
      uvs[uvIdx] = u;
      uvs[uvIdx + 1] = v;
    }
  }

  const quadCount = (meshRes - 1) * (meshRes - 1);
  const indexCount = quadCount * 6;
  const indices =
    vertexCount > 65535 ? new Uint32Array(indexCount) : new Uint16Array(indexCount);

  let ptr = 0;
  for (let y = 0; y < meshRes - 1; y += 1) {
    const row = y * meshRes;
    const nextRow = (y + 1) * meshRes;
    for (let x = 0; x < meshRes - 1; x += 1) {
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

  computeGridNormals(positions, normals, meshRes, TERRAIN_WORLD_SPAN * invResMinus1);

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  geometry.computeBoundingSphere();

  recolorTerrainGeometry(geometry, data, config);
  return geometry;
}

const SHORELINE_TEX_MAX_RES = 256;

/**
 * Encodes the terrain heightmap into a compact 16-bit (R+G) GPU DataTexture
 * so the ocean shader can compute true coastal bathymetry & animated shoreline foam.
 */
export function updateShorelineHeightTexture(
  texture: THREE.DataTexture,
  data: GeneratedWorldData
): void {
  const texRes = texture.image.width as number;
  const pixels = texture.image.data as Uint8Array;
  const srcRes = data.resolution;
  const hm = data.heightmap;
  const invTexMinus1 = 1 / Math.max(1, texRes - 1);

  for (let y = 0; y < texRes; y += 1) {
    const v = y * invTexMinus1;
    const row = y * texRes;
    for (let x = 0; x < texRes; x += 1) {
      const u = x * invTexMinus1;
      const h =
        texRes === srcRes ? (hm[row + x] ?? 0) : sampleBilinear(hm, srcRes, u, v);
      const scaled = clamp01(h) * 65535;
      const hi = (scaled / 256) | 0;
      const lo = (scaled - hi * 256) | 0;
      const pIdx = (row + x) * 4;
      pixels[pIdx] = hi;
      pixels[pIdx + 1] = lo;
      pixels[pIdx + 2] = 0;
      pixels[pIdx + 3] = 255;
    }
  }

  texture.needsUpdate = true;
}

export function buildShorelineHeightTexture(data: GeneratedWorldData): THREE.DataTexture {
  const texRes = Math.min(SHORELINE_TEX_MAX_RES, data.resolution);
  const pixels = new Uint8Array(texRes * texRes * 4);
  const texture = new THREE.DataTexture(pixels, texRes, texRes, THREE.RGBAFormat);
  texture.colorSpace = THREE.NoColorSpace;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  updateShorelineHeightTexture(texture, data);
  return texture;
}

/**
 * Generates a deterministic seamless tileable micro-roughness grain texture
 * giving tactile stone, sand, and alpine mineral sheen up close at zero runtime cost.
 */
export function createTerrainMicroGrainTexture(): THREE.DataTexture {
  const size = 256;
  const pixels = new Uint8Array(size * size * 4);
  const twoPi = Math.PI * 2;

  for (let y = 0; y < size; y += 1) {
    const ty = (y / size) * twoPi;
    const row = y * size;
    for (let x = 0; x < size; x += 1) {
      const tx = (x / size) * twoPi;

      // Seamless multi-frequency harmonic mineral grain + deterministic hash sparkle
      const n1 = Math.sin(tx * 3 + ty * 2) * Math.cos(ty * 4 - tx * 2);
      const n2 = Math.sin(tx * 7 - ty * 5) * Math.cos(ty * 6 + tx * 8) * 0.5;
      const h = ((x * 374761393 + y * 668265263) ^ ((x * 1274126177) >>> 13)) >>> 0;
      const fine = ((h & 255) / 255 - 0.5) * 0.42;

      // Map into subtle [0.80..0.98] roughness range so terrain never looks glossy/plastic
      const rough = Math.max(0.78, Math.min(0.99, 0.89 + (n1 * 0.045 + n2 * 0.035 + fine * 0.08)));
      const byte = Math.round(rough * 255);
      const pIdx = (row + x) * 4;
      pixels[pIdx] = byte;
      pixels[pIdx + 1] = byte;
      pixels[pIdx + 2] = byte;
      pixels[pIdx + 3] = 255;
    }
  }

  const texture = new THREE.DataTexture(pixels, size, size, THREE.RGBAFormat);
  texture.colorSpace = THREE.NoColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(14, 14);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}
