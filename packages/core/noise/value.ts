import { createPermutationTable, fade, lerp } from './shared';
import type { Noise2D } from './types';

/**
 * Deterministic 2D lattice value noise returning smooth values in [-1, 1].
 */
export function createValueNoise2D(seed: string | number): Noise2D {
  const perm = createPermutationTable(`value::${String(seed)}`);

  const hashGrid = (ix: number, iy: number): number => {
    const h = perm[(perm[ix & 255] as number) + (iy & 255)] as number;
    return (h / 127.5) - 1.0;
  };

  return (x: number, y: number): number => {
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const fx = x - x0;
    const fy = y - y0;

    const u = fade(fx);
    const v = fade(fy);

    const n00 = hashGrid(x0, y0);
    const n10 = hashGrid(x0 + 1, y0);
    const n01 = hashGrid(x0, y0 + 1);
    const n11 = hashGrid(x0 + 1, y0 + 1);

    const nx0 = lerp(n00, n10, u);
    const nx1 = lerp(n01, n11, u);
    return lerp(nx0, nx1, v);
  };
}
