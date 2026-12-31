export interface HeightmapStats {
  min: number;
  max: number;
  mean: number;
  minMeters: number;
  maxMeters: number;
  meanMeters: number;
  landCoverage: number;
  waterCoverage: number;
}

/**
 * 2D row-major normalized elevation grid backed by a Float32Array.
 *
 * Conventions:
 * - Length is `resolution * resolution`.
 * - Row-major indexing: `index = y * resolution + x`.
 * - Core values are normalized to `[0.0, 1.0]`.
 */
export class Heightmap {
  readonly resolution: number;
  readonly data: Float32Array;

  constructor(resolution: number, initialData?: Float32Array) {
    if (!Number.isInteger(resolution) || resolution < 2) {
      throw new Error(`Heightmap resolution must be an integer >= 2 (got ${resolution}).`);
    }
    this.resolution = resolution;
    if (initialData) {
      if (initialData.length !== resolution * resolution) {
        throw new Error(
          `Expected Float32Array of length ${resolution * resolution}, got ${initialData.length}.`
        );
      }
      this.data = initialData;
    } else {
      this.data = new Float32Array(resolution * resolution);
    }
  }

  get(x: number, y: number): number {
    const cx = x < 0 ? 0 : x >= this.resolution ? this.resolution - 1 : x;
    const cy = y < 0 ? 0 : y >= this.resolution ? this.resolution - 1 : y;
    return this.data[cy * this.resolution + cx] ?? 0;
  }

  set(x: number, y: number, value: number): void {
    if (x < 0 || x >= this.resolution || y < 0 || y >= this.resolution) return;
    this.data[y * this.resolution + x] = value;
  }

  /**
   * Smooth bilinear interpolation at normalized coordinates u, v in [0, 1].
   */
  sampleBilinear(u: number, v: number): number {
    const cu = u < 0 ? 0 : u > 1 ? 1 : u;
    const cv = v < 0 ? 0 : v > 1 ? 1 : v;

    const fx = cu * (this.resolution - 1);
    const fy = cv * (this.resolution - 1);
    const x0 = Math.floor(fx);
    const y0 = Math.floor(fy);
    const x1 = Math.min(this.resolution - 1, x0 + 1);
    const y1 = Math.min(this.resolution - 1, y0 + 1);

    const tx = fx - x0;
    const ty = fy - y0;

    const h00 = this.get(x0, y0);
    const h10 = this.get(x1, y0);
    const h01 = this.get(x0, y1);
    const h11 = this.get(x1, y1);

    const top = h00 + (h10 - h00) * tx;
    const bottom = h01 + (h11 - h01) * tx;
    return top + (bottom - top) * ty;
  }

  /**
   * Approximates local terrain slope magnitude at cell (x, y) via central differences,
   * scaled into a convenient [0, 1] steepness factor.
   */
  computeSlope(x: number, y: number): number {
    const hL = this.get(x - 1, y);
    const hR = this.get(x + 1, y);
    const hD = this.get(x, y - 1);
    const hU = this.get(x, y + 1);

    const step = 2 / (this.resolution - 1);
    const dx = (hR - hL) / step;
    const dy = (hU - hD) / step;
    const grad = Math.hypot(dx, dy);
    return Math.min(1, grad / 4.5);
  }

  /**
   * Linearly remaps current [min, max] range to [0, 1].
   */
  normalize(): this {
    const len = this.data.length;
    let min = Infinity;
    let max = -Infinity;

    for (let i = 0; i < len; i += 1) {
      const v = this.data[i] ?? 0;
      if (v < min) min = v;
      if (v > max) max = v;
    }

    const span = max - min;
    if (span <= 1e-7) {
      this.data.fill(0);
      return this;
    }

    const invSpan = 1 / span;
    for (let i = 0; i < len; i += 1) {
      this.data[i] = ((this.data[i] ?? 0) - min) * invSpan;
    }
    return this;
  }

  clamp(min = 0, max = 1): this {
    for (let i = 0; i < this.data.length; i += 1) {
      const v = this.data[i] ?? 0;
      this.data[i] = v < min ? min : v > max ? max : v;
    }
    return this;
  }

  applyMask(mask: Float32Array): this {
    if (mask.length !== this.data.length) {
      throw new Error('Mask length must match heightmap cell count.');
    }
    for (let i = 0; i < this.data.length; i += 1) {
      this.data[i] = (this.data[i] ?? 0) * (mask[i] ?? 0);
    }
    return this;
  }

  applyPowerCurve(exponent: number): this {
    for (let i = 0; i < this.data.length; i += 1) {
      const v = Math.max(0, this.data[i] ?? 0);
      this.data[i] = Math.pow(v, exponent);
    }
    return this;
  }

  /**
   * Applies a 3x3 Gaussian-weighted smoothing filter blended by `strength` in [0, 1].
   */
  smooth(strength: number, iterations = 1): this {
    const s = Math.max(0, Math.min(1, strength));
    if (s <= 0 || iterations <= 0) return this;

    const res = this.resolution;
    let src: Float32Array = this.data;
    let dst: Float32Array = new Float32Array(src.length);

    for (let iter = 0; iter < iterations; iter += 1) {
      for (let y = 0; y < res; y += 1) {
        const y0 = y > 0 ? y - 1 : 0;
        const y2 = y < res - 1 ? y + 1 : res - 1;
        const r0 = y0 * res;
        const r1 = y * res;
        const r2 = y2 * res;

        for (let x = 0; x < res; x += 1) {
          const x0 = x > 0 ? x - 1 : 0;
          const x2 = x < res - 1 ? x + 1 : res - 1;

          const blurred =
            ((src[r0 + x0] ?? 0) +
              (src[r0 + x] ?? 0) * 2 +
              (src[r0 + x2] ?? 0) +
              (src[r1 + x0] ?? 0) * 2 +
              (src[r1 + x] ?? 0) * 4 +
              (src[r1 + x2] ?? 0) * 2 +
              (src[r2 + x0] ?? 0) +
              (src[r2 + x] ?? 0) * 2 +
              (src[r2 + x2] ?? 0)) /
            16;

          const orig = src[r1 + x] ?? 0;
          dst[r1 + x] = orig + (blurred - orig) * s;
        }
      }

      if (iter < iterations - 1) {
        const tmp = src;
        src = dst;
        dst = tmp;
      }
    }

    if (dst !== this.data) {
      this.data.set(dst);
    }
    return this;
  }

  computeStats(seaLevel: number, elevationScale: number): HeightmapStats {
    const len = this.data.length;
    let min = Infinity;
    let max = -Infinity;
    let sum = 0;
    let landCount = 0;

    for (let i = 0; i < len; i += 1) {
      const v = this.data[i] ?? 0;
      if (v < min) min = v;
      if (v > max) max = v;
      sum += v;
      if (v > seaLevel) landCount += 1;
    }

    const mean = len > 0 ? sum / len : 0;
    const landCoverage = len > 0 ? landCount / len : 0;
    const toMeters = (norm: number) => (norm - seaLevel) * elevationScale;

    return {
      min,
      max,
      mean,
      minMeters: toMeters(min),
      maxMeters: toMeters(max),
      meanMeters: toMeters(mean),
      landCoverage,
      waterCoverage: 1 - landCoverage,
    };
  }

  clone(): Heightmap {
    return new Heightmap(this.resolution, new Float32Array(this.data));
  }
}
