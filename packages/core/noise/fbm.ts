import { createSimplexNoise2D } from './simplex';
import type { DomainWarpOptions, FbmOptions, Noise2D } from './types';

const DEFAULT_FBM_OPTIONS: FbmOptions = {
  frequency: 1.0,
  amplitude: 1.0,
  octaves: 4,
  persistence: 0.5,
  lacunarity: 2.0,
};

const DEFAULT_WARP_OPTIONS: DomainWarpOptions = {
  strength: 0.35,
  frequency: 1.0,
  octaves: 3,
  persistence: 0.5,
  lacunarity: 2.0,
};

/**
 * Fractal Brownian Motion (fBm) combining multiple octaves of a base 2D noise.
 * Normalizes by accumulated octave weight so output stays bounded within [-amplitude, amplitude].
 */
export function createFbm2D(
  baseNoise: Noise2D,
  options: Partial<FbmOptions> = {}
): Noise2D {
  const baseFreq = options.frequency ?? DEFAULT_FBM_OPTIONS.frequency;
  const amplitude = options.amplitude ?? DEFAULT_FBM_OPTIONS.amplitude;
  const octaves = Math.max(1, Math.floor(options.octaves ?? DEFAULT_FBM_OPTIONS.octaves));
  const persistence = options.persistence ?? DEFAULT_FBM_OPTIONS.persistence;
  const lacunarity = options.lacunarity ?? DEFAULT_FBM_OPTIONS.lacunarity;

  let maxAmplitude = 0;
  let a = 1.0;
  for (let o = 0; o < octaves; o += 1) {
    maxAmplitude += a;
    a *= persistence;
  }
  const normScale = maxAmplitude > 0 ? amplitude / maxAmplitude : 0;

  return (x: number, y: number): number => {
    let sum = 0;
    let frequency = baseFreq;
    let octaveAmp = 1.0;

    for (let o = 0; o < octaves; o += 1) {
      sum += baseNoise(x * frequency, y * frequency) * octaveAmp;
      frequency *= lacunarity;
      octaveAmp *= persistence;
    }

    return sum * normScale;
  };
}

/**
 * Ridged multifractal fBm producing sharp alpine crests and canyons in [0, amplitude].
 */
export function createRidgedFbm2D(
  baseNoise: Noise2D,
  options: Partial<FbmOptions> = {}
): Noise2D {
  const baseFreq = options.frequency ?? DEFAULT_FBM_OPTIONS.frequency;
  const amplitude = options.amplitude ?? DEFAULT_FBM_OPTIONS.amplitude;
  const octaves = Math.max(1, Math.floor(options.octaves ?? DEFAULT_FBM_OPTIONS.octaves));
  const persistence = options.persistence ?? DEFAULT_FBM_OPTIONS.persistence;
  const lacunarity = options.lacunarity ?? DEFAULT_FBM_OPTIONS.lacunarity;

  let maxAmplitude = 0;
  let a = 1.0;
  for (let o = 0; o < octaves; o += 1) {
    maxAmplitude += a;
    a *= persistence;
  }
  const normScale = maxAmplitude > 0 ? amplitude / maxAmplitude : 0;

  return (x: number, y: number): number => {
    let sum = 0;
    let frequency = baseFreq;
    let octaveAmp = 1.0;
    let weight = 1.0;

    for (let o = 0; o < octaves; o += 1) {
      const raw = baseNoise(x * frequency, y * frequency);
      const n = 1.0 - (raw < 0 ? -raw : raw);
      const signal = n * n * weight;
      const w2 = signal * 2.0;
      weight = w2 > 1.0 ? 1.0 : w2 < 0.0 ? 0.0 : w2;

      sum += signal * octaveAmp;
      frequency *= lacunarity;
      octaveAmp *= persistence;
    }

    return sum * normScale;
  };
}

/**
 * Domain-warped 2D noise displacing sample coordinates with two independent
 * seeded fBm fields for organic geological folds and irregular coastlines.
 */
export function createDomainWarpedNoise2D(
  baseNoise: Noise2D,
  seed: string | number,
  options: Partial<DomainWarpOptions> = {}
): Noise2D {
  const cfg: DomainWarpOptions = { ...DEFAULT_WARP_OPTIONS, ...options };
  const strength = cfg.strength;

  const warpNoiseX = createFbm2D(createSimplexNoise2D(`warp-x::${String(seed)}`), {
    frequency: cfg.frequency,
    octaves: cfg.octaves,
    persistence: cfg.persistence,
    lacunarity: cfg.lacunarity,
    amplitude: 1.0,
  });

  const warpNoiseY = createFbm2D(createSimplexNoise2D(`warp-y::${String(seed)}`), {
    frequency: cfg.frequency,
    octaves: cfg.octaves,
    persistence: cfg.persistence,
    lacunarity: cfg.lacunarity,
    amplitude: 1.0,
  });

  return (x: number, y: number): number => {
    const dx = warpNoiseX(x + 5.2, y + 1.3) * strength;
    const dy = warpNoiseY(x - 2.8, y + 8.7) * strength;
    return baseNoise(x + dx, y + dy);
  };
}
