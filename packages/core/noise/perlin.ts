import { createPermutationTable, fade, lerp } from './shared';
import type { Noise2D } from './types';

// 8 unit-length 2D gradients spaced at 45-degree intervals.
const INV_SQRT2 = Math.SQRT1_2;
const GRAD2: readonly (readonly [number, number])[] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [INV_SQRT2, INV_SQRT2],
  [-INV_SQRT2, INV_SQRT2],
  [INV_SQRT2, -INV_SQRT2],
  [-INV_SQRT2, -INV_SQRT2],
];

function dotGrad(hash: number, dx: number, dy: number): number {
  const g = GRAD2[hash & 7] as readonly [number, number];
  return g[0] * dx + g[1] * dy;
}

/**
 * Deterministic 2D improved Perlin gradient noise returning values in [-1, 1].
 */
export function createPerlinNoise2D(seed: string | number): Noise2D {
  const perm = createPermutationTable(`perlin::${String(seed)}`);

  return (x: number, y: number): number => {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const xf = x - xi;
    const yf = y - yi;

    const X = xi & 255;
    const Y = yi & 255;

    const u = fade(xf);
    const v = fade(yf);

    const aa = perm[(perm[X] as number) + Y] as number;
    const ab = perm[(perm[X] as number) + Y + 1] as number;
    const ba = perm[(perm[X + 1] as number) + Y] as number;
    const bb = perm[(perm[X + 1] as number) + Y + 1] as number;

    const x1 = lerp(dotGrad(aa, xf, yf), dotGrad(ba, xf - 1, yf), u);
    const x2 = lerp(dotGrad(ab, xf, yf - 1), dotGrad(bb, xf - 1, yf - 1), u);

    // Scale by sqrt(2) so theoretical extrema approach [-1, 1], then clamp safely.
    const raw = lerp(x1, x2, v) * Math.SQRT2;
    return raw < -1 ? -1 : raw > 1 ? 1 : raw;
  };
}
