import { deriveSeed, hashSeed } from './hash';

export interface SerializedRandomState {
  readonly algorithm: 'mulberry32';
  readonly seedInput: string;
  readonly initialSeed: number;
  readonly state: number;
}

/**
 * Deterministic seeded pseudo-random number generator powered by Mulberry32.
 *
 * Never relies on Math.random() or wall-clock time. Supports independent
 * child streams via `fork(streamName)` so generation stages remain decoupled.
 */
export class SeededRandom {
  private readonly seedInput: string;
  private readonly initialSeed: number;
  private state: number;

  constructor(seed: string | number) {
    this.seedInput = String(seed);
    this.initialSeed = hashSeed(seed);
    this.state = this.initialSeed;
  }

  private static fromInternal(
    seedInput: string,
    initialSeed: number,
    state: number
  ): SeededRandom {
    const instance = Object.create(SeededRandom.prototype) as SeededRandom;
    Object.defineProperty(instance, 'seedInput', { value: seedInput, writable: false });
    Object.defineProperty(instance, 'initialSeed', { value: initialSeed >>> 0, writable: false });
    instance.state = state >>> 0;
    return instance;
  }

  /**
   * Restores a SeededRandom instance from a previously serialized snapshot.
   */
  static fromState(serialized: SerializedRandomState): SeededRandom {
    return SeededRandom.fromInternal(
      serialized.seedInput,
      serialized.initialSeed,
      serialized.state
    );
  }

  /**
   * Returns a deterministic unsigned 32-bit integer in [0, 2^32 - 1].
   */
  nextUint32(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(this.state ^ (this.state >>> 15), 1 | this.state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return (t ^ (t >>> 14)) >>> 0;
  }

  /**
   * Returns a deterministic floating-point number in [0, 1).
   */
  next(): number {
    return this.nextUint32() / 0x100000000;
  }

  /**
   * Returns a deterministic floating-point number in [min, max).
   */
  range(min: number, max: number): number {
    return min + (max - min) * this.next();
  }

  /**
   * Returns a deterministic integer in [min, max] (inclusive).
   */
  int(min: number, max: number): number {
    const lo = Math.ceil(Math.min(min, max));
    const hi = Math.floor(Math.max(min, max));
    return lo + Math.floor(this.next() * (hi - lo + 1));
  }

  /**
   * Returns true with the given probability in [0, 1].
   */
  boolean(probability = 0.5): boolean {
    return this.next() < probability;
  }

  /**
   * Returns a normally distributed sample using the Box-Muller transform.
   */
  gaussian(mean = 0, stdDev = 1): number {
    // Clamp u1 away from 0 so Math.log(u1) is always finite.
    const u1 = Math.max(this.next(), Number.EPSILON);
    const u2 = this.next();
    const z0 = Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
    return mean + z0 * stdDev;
  }

  /**
   * Picks a deterministic element from a non-empty array.
   */
  pick<T>(items: readonly T[]): T {
    if (items.length === 0) {
      throw new Error('Cannot pick an element from an empty array.');
    }
    const index = Math.floor(this.next() * items.length);
    return items[index] as T;
  }

  /**
   * Performs a deterministic in-place Fisher-Yates shuffle and returns the array.
   */
  shuffle<T>(items: T[]): T[] {
    for (let i = items.length - 1; i > 0; i -= 1) {
      const j = Math.floor(this.next() * (i + 1));
      const tmp = items[i] as T;
      items[i] = items[j] as T;
      items[j] = tmp;
    }
    return items;
  }

  /**
   * Creates an independent child PRNG stream for a named subsystem or stage
   * without advancing this parent generator's internal state.
   */
  fork(streamName: string): SeededRandom {
    const childSeed = deriveSeed(this.initialSeed, streamName);
    return SeededRandom.fromInternal(`${this.seedInput}::${streamName}`, childSeed, childSeed);
  }

  /**
   * Returns the normalized 32-bit initial seed.
   */
  getSeed(): number {
    return this.initialSeed;
  }

  /**
   * Returns a JSON-serializable snapshot of the generator state.
   */
  getState(): SerializedRandomState {
    return {
      algorithm: 'mulberry32',
      seedInput: this.seedInput,
      initialSeed: this.initialSeed,
      state: this.state,
    };
  }
}

export function createRandomStream(seed: string | number): SeededRandom {
  return new SeededRandom(seed);
}
