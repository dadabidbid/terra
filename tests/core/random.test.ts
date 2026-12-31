import { describe, expect, it } from 'vitest';
import { SeededRandom, createRandomStream, deriveSeed, hashSeed } from '@terra/core';

describe('seed hashing', () => {
  it('produces identical uint32 hashes for identical inputs', () => {
    expect(hashSeed('TERRA-01')).toBe(hashSeed('TERRA-01'));
    expect(hashSeed(42)).toBe(hashSeed(42));
    expect(hashSeed(-0)).toBe(hashSeed(0));
  });

  it('produces distinct hashes for closely related strings and numbers', () => {
    expect(hashSeed('world-1')).not.toBe(hashSeed('world-2'));
    expect(hashSeed(1)).not.toBe(hashSeed(2));
    expect(hashSeed('42')).not.toBe(hashSeed(42));
  });

  it('derives distinct stage seeds from a common root seed', () => {
    const root = hashSeed('CALDERA-8841');
    const landmass = deriveSeed(root, 'landmass');
    const climate = deriveSeed(root, 'climate');
    const terrain = deriveSeed(root, 'terrain');

    expect(new Set([root, landmass, climate, terrain]).size).toBe(4);
  });
});

describe('SeededRandom', () => {
  it('generates bit-identical sequences for identical seeds', () => {
    const a = createRandomStream('TERRA-DETERMINISM');
    const b = createRandomStream('TERRA-DETERMINISM');

    const seqA = Array.from({ length: 100 }, () => a.next());
    const seqB = Array.from({ length: 100 }, () => b.next());

    expect(seqA).toEqual(seqB);
  });

  it('generates distinct sequences for different seeds', () => {
    const a = new SeededRandom('SEED-ALPHA');
    const b = new SeededRandom('SEED-BETA');

    const seqA = Array.from({ length: 20 }, () => a.nextUint32());
    const seqB = Array.from({ length: 20 }, () => b.nextUint32());

    expect(seqA).not.toEqual(seqB);
  });

  it('keeps values within documented bounds for next, range, and int', () => {
    const rng = new SeededRandom(123456);
    for (let i = 0; i < 500; i += 1) {
      const u = rng.next();
      expect(u).toBeGreaterThanOrEqual(0);
      expect(u).toBeLessThan(1);

      const r = rng.range(-10, 25);
      expect(r).toBeGreaterThanOrEqual(-10);
      expect(r).toBeLessThan(25);

      const k = rng.int(3, 9);
      expect(Number.isInteger(k)).toBe(true);
      expect(k).toBeGreaterThanOrEqual(3);
      expect(k).toBeLessThanOrEqual(9);
    }
  });

  it('isolates forked streams without disturbing parent state', () => {
    const parent1 = new SeededRandom('ISLAND-FORK');
    const parent2 = new SeededRandom('ISLAND-FORK');

    const childA = parent1.fork('landmass');
    const childB = parent1.fork('climate');

    expect(childA.next()).not.toBe(childB.next());
    // Parent1 must still produce the exact same sequence as parent2
    expect(parent1.nextUint32()).toBe(parent2.nextUint32());
    expect(parent1.nextUint32()).toBe(parent2.nextUint32());
  });

  it('serializes and restores generator state seamlessly', () => {
    const original = new SeededRandom('SERIALIZE-ME');
    for (let i = 0; i < 15; i += 1) {
      original.next();
    }

    const snapshot = original.getState();
    const restored = SeededRandom.fromState(snapshot);

    const remainingOriginal = Array.from({ length: 30 }, () => original.next());
    const remainingRestored = Array.from({ length: 30 }, () => restored.next());

    expect(remainingRestored).toEqual(remainingOriginal);
  });

  it('deterministically shuffles and picks items', () => {
    const rngA = new SeededRandom('SHUFFLE');
    const rngB = new SeededRandom('SHUFFLE');
    const arrA = [1, 2, 3, 4, 5, 6, 7, 8];
    const arrB = [1, 2, 3, 4, 5, 6, 7, 8];

    expect(rngA.shuffle(arrA)).toEqual(rngB.shuffle(arrB));
    expect(rngA.pick(arrA)).toBe(rngB.pick(arrB));
  });
});
