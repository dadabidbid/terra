import { createPermutationTable } from './shared';
import type { Noise2D } from './types';

// 2D Simplex skew and unskew constants:
// F2 = 0.5 * (sqrt(3) - 1), G2 = (3 - sqrt(3)) / 6
const F2 = 0.5 * (Math.sqrt(3.0) - 1.0);
const G2 = (3.0 - Math.sqrt(3.0)) / 6.0;

// 12 well-distributed 2D gradient vectors (Gustavson's classic set).
const GRAD3: readonly (readonly [number, number])[] = [
  [1, 1],
  [-1, 1],
  [1, -1],
  [-1, -1],
  [1, 0],
  [-1, 0],
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [0, 1],
  [0, -1],
];

/**
 * Deterministic 2D Simplex gradient noise returning smooth, isotropic values in [-1, 1].
 */
export function createSimplexNoise2D(seed: string | number): Noise2D {
  const perm = createPermutationTable(`simplex::${String(seed)}`);
  const permMod12 = new Uint8Array(512);
  for (let i = 0; i < 512; i += 1) {
    permMod12[i] = (perm[i] as number) % 12;
  }

  return (xin: number, yin: number): number => {
    // Skew input space into simplex cell grid
    const s = (xin + yin) * F2;
    const i = Math.floor(xin + s);
    const j = Math.floor(yin + s);
    const t = (i + j) * G2;

    const X0 = i - t;
    const Y0 = j - t;
    const x0 = xin - X0;
    const y0 = yin - Y0;

    // Determine which simplex triangle (upper or lower) contains (x0, y0)
    const i1 = x0 > y0 ? 1 : 0;
    const j1 = x0 > y0 ? 0 : 1;

    const x1 = x0 - i1 + G2;
    const y1 = y0 - j1 + G2;
    const x2 = x0 - 1.0 + 2.0 * G2;
    const y2 = y0 - 1.0 + 2.0 * G2;

    const ii = i & 255;
    const jj = j & 255;

    const gi0 = permMod12[ii + (perm[jj] as number)] as number;
    const gi1 = permMod12[ii + i1 + (perm[jj + j1] as number)] as number;
    const gi2 = permMod12[ii + 1 + (perm[jj + 1] as number)] as number;

    let n0 = 0;
    let t0 = 0.5 - x0 * x0 - y0 * y0;
    if (t0 >= 0) {
      const g0 = GRAD3[gi0] as readonly [number, number];
      t0 *= t0;
      n0 = t0 * t0 * (g0[0] * x0 + g0[1] * y0);
    }

    let n1 = 0;
    let t1 = 0.5 - x1 * x1 - y1 * y1;
    if (t1 >= 0) {
      const g1 = GRAD3[gi1] as readonly [number, number];
      t1 *= t1;
      n1 = t1 * t1 * (g1[0] * x1 + g1[1] * y1);
    }

    let n2 = 0;
    let t2 = 0.5 - x2 * x2 - y2 * y2;
    if (t2 >= 0) {
      const g2 = GRAD3[gi2] as readonly [number, number];
      t2 *= t2;
      n2 = t2 * t2 * (g2[0] * x2 + g2[1] * y2);
    }

    // Scale to [-1, 1]
    const result = 70.0 * (n0 + n1 + n2);
    return result < -1 ? -1 : result > 1 ? 1 : result;
  };
}
