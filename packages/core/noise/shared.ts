import { SeededRandom } from '../random';

/**
 * Quintic Hermite fade curve 6t^5 - 15t^4 + 10t^3 with zero 1st and 2nd
 * derivatives at t = 0 and t = 1 to prevent grid-line artifacts.
 */
export function fade(t: number): number {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Builds a deterministic 512-entry doubled permutation table (0..255 repeated)
 * from a seeded PRNG stream.
 */
export function createPermutationTable(seed: string | number): Uint8Array {
  const rng = new SeededRandom(seed);
  const p = new Uint8Array(256);
  for (let i = 0; i < 256; i += 1) {
    p[i] = i;
  }
  for (let i = 255; i > 0; i -= 1) {
    const j = Math.floor(rng.next() * (i + 1));
    const tmp = p[i] as number;
    p[i] = p[j] as number;
    p[j] = tmp;
  }

  const perm = new Uint8Array(512);
  for (let i = 0; i < 512; i += 1) {
    perm[i] = p[i & 255] as number;
  }
  return perm;
}
