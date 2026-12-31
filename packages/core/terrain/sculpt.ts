export type SculptTool =
  | 'raise'
  | 'lower'
  | 'smooth'
  | 'flatten'
  | 'water'
  | 'foliage'
  | 'clear-foliage';

export interface SculptBrushStroke {
  tool: SculptTool;
  /** Normalized center coordinates in [0, 1]. */
  u: number;
  v: number;
  /** Brush radius as fraction of map width (e.g. 0.03–0.20). */
  radius: number;
  /** Brush strength per stroke step in [0.05, 1.0]. */
  strength: number;
  /** Target elevation for 'flatten' tool (sampled at stroke start). */
  targetElevation?: number;
  /** Current sea level (used by water sculpt brush to grade basins naturally). */
  seaLevel?: number;
}

/**
 * Non-destructive sculpt edit layer stored separately from procedural generation
 * so changing sliders (Sea Level, Climate, Erosion, etc.) preserves manual edits!
 */
export interface SculptOverrides {
  resolution: number;
  /** Additive elevation delta applied on top of procedural heightmap. */
  heightDelta: Float32Array;
  /** 0 = untouched, 1 = painted inland water/river, -1 = erased water. */
  waterPaint: Int8Array;
  /** 0 = untouched, 1 = painted lush forest, -1 = cleared glade (no trees). */
  foliagePaint: Int8Array;
}

export function createSculptOverrides(resolution: number): SculptOverrides {
  const count = resolution * resolution;
  return {
    resolution,
    heightDelta: new Float32Array(count),
    waterPaint: new Int8Array(count),
    foliagePaint: new Int8Array(count),
  };
}

export function cloneSculptOverrides(src: SculptOverrides): SculptOverrides {
  return {
    resolution: src.resolution,
    heightDelta: new Float32Array(src.heightDelta),
    waterPaint: new Int8Array(src.waterPaint),
    foliagePaint: new Int8Array(src.foliagePaint),
  };
}

export function hasSculptEdits(overrides: SculptOverrides | null): boolean {
  if (!overrides) return false;
  for (let i = 0; i < overrides.heightDelta.length; i += 1) {
    if (
      Math.abs(overrides.heightDelta[i] ?? 0) > 1e-5 ||
      (overrides.waterPaint[i] ?? 0) !== 0 ||
      (overrides.foliagePaint[i] ?? 0) !== 0
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Resamples existing SculptOverrides cleanly if the user changes heightmap resolution
 * (e.g. sculpting at 256^2 and then switching to 512^2 keeps your edits!).
 */
export function resampleSculptOverrides(
  src: SculptOverrides,
  targetResolution: number
): SculptOverrides {
  if (src.resolution === targetResolution) return src;
  const dst = createSculptOverrides(targetResolution);
  const srcRes = src.resolution;
  const invDst = 1 / (targetResolution - 1);

  for (let y = 0; y < targetResolution; y += 1) {
    const sy = (y * invDst) * (srcRes - 1);
    const y0 = Math.floor(sy);
    const y1 = Math.min(srcRes - 1, y0 + 1);
    const ty = sy - y0;
    const ny = Math.round(sy);

    for (let x = 0; x < targetResolution; x += 1) {
      const sx = (x * invDst) * (srcRes - 1);
      const x0 = Math.floor(sx);
      const x1 = Math.min(srcRes - 1, x0 + 1);
      const tx = sx - x0;
      const nx = Math.round(sx);

      // Bilinear for smooth height delta
      const d00 = src.heightDelta[y0 * srcRes + x0] ?? 0;
      const d10 = src.heightDelta[y0 * srcRes + x1] ?? 0;
      const d01 = src.heightDelta[y1 * srcRes + x0] ?? 0;
      const d11 = src.heightDelta[y1 * srcRes + x1] ?? 0;
      const top = d00 + (d10 - d00) * tx;
      const bot = d01 + (d11 - d01) * tx;

      const dIdx = y * targetResolution + x;
      const nearestSrcIdx = ny * srcRes + nx;
      dst.heightDelta[dIdx] = top + (bot - top) * ty;
      dst.waterPaint[dIdx] = src.waterPaint[nearestSrcIdx] ?? 0;
      dst.foliagePaint[dIdx] = src.foliagePaint[nearestSrcIdx] ?? 0;
    }
  }

  return dst;
}

/**
 * Re-applies non-destructive SculptOverrides on top of a freshly generated world grid.
 */
export function applySculptOverridesToWorld(
  heightmap: Float32Array,
  waterMask: Uint8Array,
  resolution: number,
  overrides: SculptOverrides,
  seaLevel: number
): void {
  const aligned =
    overrides.resolution === resolution
      ? overrides
      : resampleSculptOverrides(overrides, resolution);

  const shallowThreshold = Math.max(0, seaLevel - 0.1);

  for (let i = 0; i < heightmap.length; i += 1) {
    const delta = aligned.heightDelta[i] ?? 0;
    if (Math.abs(delta) > 1e-6) {
      const next = (heightmap[i] ?? 0) + delta;
      heightmap[i] = next < 0 ? 0 : next > 1 ? 1 : next;
    }

    const h = heightmap[i] ?? 0;
    const wp = aligned.waterPaint[i] ?? 0;

    if (wp === 1) {
      // Painted inland water/river
      waterMask[i] = h <= shallowThreshold ? 2 : 3;
    } else if (wp === -1 && waterMask[i] === 3) {
      waterMask[i] = h <= seaLevel ? 1 : 0;
    } else if (Math.abs(delta) > 1e-6) {
      // Keep ocean/land boundary accurate where height was sculpted
      if (h <= shallowThreshold) {
        waterMask[i] = 2;
      } else if (h <= seaLevel) {
        waterMask[i] = 1;
      } else if (waterMask[i] === 1 || waterMask[i] === 2) {
        waterMask[i] = 0;
      }
    }
  }
}

/**
 * Pure sculpting kernel operating on live world grids AND recording changes into
 * non-destructive SculptOverrides so edits survive future slider regenerations.
 */
export function applySculptBrush(
  heightmap: Float32Array,
  resolution: number,
  stroke: SculptBrushStroke,
  waterMask?: Uint8Array,
  overrides?: SculptOverrides
): boolean {
  const cx = stroke.u * (resolution - 1);
  const cy = stroke.v * (resolution - 1);
  const rCells = Math.max(1.5, stroke.radius * resolution);
  const rSq = rCells * rCells;

  const minX = Math.max(1, Math.floor(cx - rCells));
  const maxX = Math.min(resolution - 2, Math.ceil(cx + rCells));
  const minY = Math.max(1, Math.floor(cy - rCells));
  const maxY = Math.min(resolution - 2, Math.ceil(cy + rCells));

  if (minX > maxX || minY > maxY) return false;

  const strength = Math.max(0.05, Math.min(1, stroke.strength));
  const deltaMag = strength * 0.03;
  const seaLevel = stroke.seaLevel ?? 0.35;

  let snapshot: Float32Array | null = null;
  if (stroke.tool === 'smooth') {
    snapshot = new Float32Array(heightmap);
  }

  const centerIdx =
    Math.max(0, Math.min(resolution - 1, Math.round(cy))) * resolution +
    Math.max(0, Math.min(resolution - 1, Math.round(cx)));
  const flattenTarget = stroke.targetElevation ?? (heightmap[centerIdx] ?? 0.5);

  let modified = false;

  for (let y = minY; y <= maxY; y += 1) {
    const dy = y - cy;
    const row = y * resolution;
    for (let x = minX; x <= maxX; x += 1) {
      const dx = x - cx;
      const distSq = dx * dx + dy * dy;
      if (distSq >= rSq) continue;

      const normDist = Math.sqrt(distSq) / rCells;
      const falloff = (1 - normDist) * (1 - normDist) * (1 + 2 * normDist);
      const idx = row + x;
      const cur = heightmap[idx] ?? 0;

      if (stroke.tool === 'foliage') {
        if (overrides && normDist < 0.85 && cur > seaLevel + 0.015) {
          if (overrides.foliagePaint[idx] !== 1) {
            overrides.foliagePaint[idx] = 1;
            modified = true;
          }
        }
        continue;
      }

      if (stroke.tool === 'clear-foliage') {
        if (overrides && normDist < 0.9) {
          if (overrides.foliagePaint[idx] !== -1) {
            overrides.foliagePaint[idx] = -1;
            modified = true;
          }
        }
        continue;
      }

      if (stroke.tool === 'water') {
        // Carve a gentle recessed riverbed/lake depression and mark as inland water
        const carve = deltaMag * 0.65 * falloff;
        const nextH = Math.max(0.04, cur - carve);
        const appliedDelta = nextH - cur;
        heightmap[idx] = nextH;
        if (overrides) {
          overrides.heightDelta[idx] = (overrides.heightDelta[idx] ?? 0) + appliedDelta;
          if (normDist < 0.68) {
            overrides.waterPaint[idx] = 1;
            overrides.foliagePaint[idx] = -1; // clear trees inside painted water
          }
        }
        if (waterMask && normDist < 0.68) {
          waterMask[idx] = nextH <= seaLevel - 0.1 ? 2 : 3;
        }
        modified = true;
        continue;
      }

      let next = cur;
      switch (stroke.tool) {
        case 'raise':
          next = cur + deltaMag * falloff;
          break;
        case 'lower':
          next = cur - deltaMag * falloff;
          break;
        case 'flatten':
          next = cur + (flattenTarget - cur) * Math.min(0.85, strength * 0.38) * falloff;
          break;
        case 'smooth': {
          const src = snapshot!;
          const avg =
            ((src[idx - resolution - 1] ?? cur) +
              (src[idx - resolution] ?? cur) * 2 +
              (src[idx - resolution + 1] ?? cur) +
              (src[idx - 1] ?? cur) * 2 +
              cur * 4 +
              (src[idx + 1] ?? cur) * 2 +
              (src[idx + resolution - 1] ?? cur) +
              (src[idx + resolution] ?? cur) * 2 +
              (src[idx + resolution + 1] ?? cur)) /
            16;
          next = cur + (avg - cur) * Math.min(0.95, strength * 0.78) * falloff;
          break;
        }
      }

      const clamped = next < 0 ? 0 : next > 1 ? 1 : next;
      const appliedDelta = clamped - cur;
      if (Math.abs(appliedDelta) > 1e-6) {
        heightmap[idx] = clamped;
        if (overrides) {
          overrides.heightDelta[idx] = (overrides.heightDelta[idx] ?? 0) + appliedDelta;
          // Raising terrain well above water clears painted water marks naturally
          if (stroke.tool === 'raise' && normDist < 0.5 && overrides.waterPaint[idx] === 1) {
            overrides.waterPaint[idx] = 0;
          }
        }
        if (waterMask) {
          if (clamped <= seaLevel - 0.1) waterMask[idx] = 2;
          else if (clamped <= seaLevel) waterMask[idx] = 1;
          else if (waterMask[idx] === 1 || waterMask[idx] === 2) waterMask[idx] = 0;
        }
        modified = true;
      }
    }
  }

  return modified;
}
