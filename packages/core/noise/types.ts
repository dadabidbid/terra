export type Noise2D = (x: number, y: number) => number;

export interface FbmOptions {
  /** Base sampling frequency (default: 1.0). */
  frequency: number;
  /** Output amplitude multiplier (default: 1.0). */
  amplitude: number;
  /** Number of octaves to accumulate (default: 4). */
  octaves: number;
  /** Amplitude multiplier per octave (default: 0.5). */
  persistence: number;
  /** Frequency multiplier per octave (default: 2.0). */
  lacunarity: number;
}

export interface DomainWarpOptions {
  /** Coordinate displacement strength (default: 0.35). */
  strength: number;
  /** Frequency of the warp displacement fields (default: 1.0). */
  frequency: number;
  /** Number of fBm octaves in the warp field (default: 3). */
  octaves: number;
  /** Persistence of the warp fBm (default: 0.5). */
  persistence: number;
  /** Lacunarity of the warp fBm (default: 2.0). */
  lacunarity: number;
}
