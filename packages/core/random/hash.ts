/**
 * Deterministic 32-bit seed hashing utilities.
 *
 * Uses FNV-1a 32-bit followed by a SplitMix32 avalanche finalizer so even
 * closely related strings (e.g. "world-1" vs "world-2") produce well-separated
 * 32-bit seeds across the entire uint32 domain.
 */

const FNV_OFFSET_BASIS = 0x811c9dc5;
const FNV_PRIME = 0x01000193;

function avalanche32(value: number): number {
  let x = value >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b) >>> 0;
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35) >>> 0;
  x = (x ^ (x >>> 16)) >>> 0;
  return x;
}

/**
 * Hashes a textual or numerical seed into an unsigned 32-bit integer.
 */
export function hashSeed(seed: string | number): number {
  const normalized =
    typeof seed === 'number'
      ? Number.isFinite(seed)
        ? `num:${Object.is(seed, -0) ? '0' : String(seed)}`
        : 'num:0'
      : `str:${seed}`;

  let hash = FNV_OFFSET_BASIS;
  for (let i = 0; i < normalized.length; i += 1) {
    hash ^= normalized.charCodeAt(i);
    hash = Math.imul(hash, FNV_PRIME) >>> 0;
  }

  return avalanche32(hash);
}

/**
 * Derives an independent 32-bit stream seed from a base seed and a domain salt
 * (such as a generation stage name like "landmass" or "climate").
 */
export function deriveSeed(baseSeed: number, salt: string | number): number {
  const saltHash = hashSeed(salt);
  const combined = ((baseSeed >>> 0) ^ Math.imul(saltHash, 0x9e3779b1)) >>> 0;
  return avalanche32(combined);
}
