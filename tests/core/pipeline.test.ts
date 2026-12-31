import { describe, expect, it } from 'vitest';
import { SeededRandom, generateLandmassMask, generateWorld } from '@terra/core';
import { DEFAULT_WORLD_CONFIG, WORLD_PRESETS } from '@terra/world-config';

describe('landmass mask generation', () => {
  it('is deterministic, attenuates at boundaries, and produces hierarchical island sizes', () => {
    const res = 64;
    const resA = generateLandmassMask(
      res,
      DEFAULT_WORLD_CONFIG.landmass,
      new SeededRandom('MASK-TEST')
    );
    const resB = generateLandmassMask(
      res,
      DEFAULT_WORLD_CONFIG.landmass,
      new SeededRandom('MASK-TEST')
    );

    expect(resA.mask).toEqual(resB.mask);

    // Outer boundary cells should be near zero so islands stay framed within ocean
    expect(resA.mask[0]).toBeLessThan(0.05);
    expect(resA.mask[res - 1]).toBeLessThan(0.05);
    expect(resA.mask[res * (res - 1)]).toBeLessThan(0.05);

    // Interior should contain substantial landmass signal
    const peak = Math.max(...resA.mask);
    expect(peak).toBeGreaterThan(0.5);

    // Multi-island hierarchy: primary main island is larger than smaller companion islets
    const arch = generateLandmassMask(
      res,
      { ...DEFAULT_WORLD_CONFIG.landmass, islandCount: 4 },
      new SeededRandom('HIERARCHY-TEST')
    );
    expect(arch.islands.length).toBe(4);
    expect(arch.islands[0]!.radius).toBeGreaterThan(arch.islands[3]!.radius);
  });
});

describe('end-to-end world generation pipeline', () => {
  it('produces bit-identical numerical grids for identical seeds and configs', () => {
    const cfg = {
      ...DEFAULT_WORLD_CONFIG,
      general: { ...DEFAULT_WORLD_CONFIG.general, resolution: 128 as const },
    };

    const runA = generateWorld(cfg);
    const runB = generateWorld(cfg);

    expect(runA.data.heightmap).toEqual(runB.data.heightmap);
    expect(runA.data.waterMask).toEqual(runB.data.waterMask);
    expect(runA.data.temperatureMap).toEqual(runB.data.temperatureMap);
    expect(runA.data.moistureMap).toEqual(runB.data.moistureMap);
    expect(runA.data.biomeMap).toEqual(runB.data.biomeMap);

    expect(runA.metadata.landCoverage).toBe(runB.metadata.landCoverage);
    expect(runA.metadata.maximumElevation).toBe(runB.metadata.maximumElevation);
    expect(runA.metadata.biomeDistribution).toEqual(runB.metadata.biomeDistribution);
  });

  it('produces meaningfully different heightmaps for different seeds', () => {
    const cfgA = {
      ...DEFAULT_WORLD_CONFIG,
      general: { ...DEFAULT_WORLD_CONFIG.general, seed: 'ISLAND-ONE', resolution: 128 as const },
    };
    const cfgB = {
      ...DEFAULT_WORLD_CONFIG,
      general: { ...DEFAULT_WORLD_CONFIG.general, seed: 'ISLAND-TWO', resolution: 128 as const },
    };

    const runA = generateWorld(cfgA);
    const runB = generateWorld(cfgB);
    expect(runA.data.heightmap).not.toEqual(runB.data.heightmap);
  });

  it('generates valid land and water coverage across all 7 presets', () => {
    for (const preset of WORLD_PRESETS) {
      const result = generateWorld({
        ...preset.config,
        general: { ...preset.config.general, resolution: 128 },
      });

      expect(result.metadata.landCoverage, preset.id).toBeGreaterThan(0.05);
      expect(result.metadata.waterCoverage, preset.id).toBeGreaterThan(0.05);
      expect(
        result.metadata.landCoverage + result.metadata.waterCoverage,
        preset.id
      ).toBeCloseTo(1, 3);
    }
  });

  it('reports sequential stage progress and respects cancellation', () => {
    const stages: string[] = [];
    const cfg = {
      ...DEFAULT_WORLD_CONFIG,
      general: { ...DEFAULT_WORLD_CONFIG.general, resolution: 128 as const },
    };

    generateWorld(cfg, {
      onProgress: (p) => stages.push(p.stage),
    });

    expect(stages).toEqual([
      'seed-init',
      'landmass',
      'terrain',
      'sea-level',
      'climate',
      'hydrology',
      'biomes',
      'assembly',
    ]);

    expect(() =>
      generateWorld(cfg, {
        isCancelled: () => true,
      })
    ).toThrow('GENERATION_CANCELLED');
  });

  it('produces genuinely distinct natural geomorphology across landform archetypes', () => {
    const plains = generateWorld({
      ...DEFAULT_WORLD_CONFIG,
      general: { ...DEFAULT_WORLD_CONFIG.general, seed: 'PLAINS-01', resolution: 128 },
      landmass: { ...DEFAULT_WORLD_CONFIG.landmass, landform: 'coastal-plains' },
    });

    const solitary = generateWorld({
      ...DEFAULT_WORLD_CONFIG,
      general: { ...DEFAULT_WORLD_CONFIG.general, seed: 'PEAK-01', resolution: 128 },
      landmass: { ...DEFAULT_WORLD_CONFIG.landmass, landform: 'solitary-peak' },
    });

    const river = generateWorld({
      ...DEFAULT_WORLD_CONFIG,
      general: { ...DEFAULT_WORLD_CONFIG.general, seed: 'RIVER-01', resolution: 128 },
      landmass: { ...DEFAULT_WORLD_CONFIG.landmass, landform: 'river-valley' },
    });

    const caldera = generateWorld({
      ...DEFAULT_WORLD_CONFIG,
      general: { ...DEFAULT_WORLD_CONFIG.general, seed: 'CALDERA-01', resolution: 128 },
      landmass: { ...DEFAULT_WORLD_CONFIG.landmass, landform: 'caldera-lake' },
    });

    // Coastal plains stay genuinely low-relief without forced snow peaks
    expect(plains.metadata.resolvedLandform).toBe('coastal-plains');
    expect(plains.metadata.maximumElevation).toBeLessThan(solitary.metadata.maximumElevation);
    expect(plains.metadata.biomeDistribution['Snow & Alpine']).toBeUndefined();

    // River valley & caldera lake both carve substantial inland water channels/basins
    const riverCells = river.data.waterMask.filter((v) => v === 3).length;
    const calderaCells = caldera.data.waterMask.filter((v) => v === 3).length;
    expect(riverCells).toBeGreaterThan(80);
    expect(calderaCells).toBeGreaterThan(200);
  });

  it('produces genuinely separated islands when islandCount is 4 or 6', () => {
    const countMajorIslands = (waterMask: Uint8Array, res: number): number => {
      const visited = new Uint8Array(res * res);
      let islands = 0;

      for (let i = 0; i < res * res; i += 1) {
        if (visited[i] || waterMask[i] !== 0) continue;
        const queue = [i];
        visited[i] = 1;
        let size = 0;

        while (queue.length > 0) {
          const cur = queue.pop()!;
          size += 1;
          const x = cur % res;
          const y = Math.floor(cur / res);
          const neighbors = [
            x > 0 ? cur - 1 : -1,
            x < res - 1 ? cur + 1 : -1,
            y > 0 ? cur - res : -1,
            y < res - 1 ? cur + res : -1,
          ];
          for (const n of neighbors) {
            if (n >= 0 && !visited[n] && waterMask[n] === 0) {
              visited[n] = 1;
              queue.push(n);
            }
          }
        }

        if (size >= 30) islands += 1;
      }

      return islands;
    };

    const fourIslandWorld = generateWorld({
      ...DEFAULT_WORLD_CONFIG,
      general: { ...DEFAULT_WORLD_CONFIG.general, seed: 'ARCH-FOUR', resolution: 128 },
      landmass: { ...DEFAULT_WORLD_CONFIG.landmass, islandCount: 4, landform: 'auto' },
    });

    const sixIslandWorld = generateWorld({
      ...DEFAULT_WORLD_CONFIG,
      general: { ...DEFAULT_WORLD_CONFIG.general, seed: 'ARCH-SIX', resolution: 128 },
      landmass: { ...DEFAULT_WORLD_CONFIG.landmass, islandCount: 6, landform: 'auto' },
    });

    expect(countMajorIslands(fourIslandWorld.data.waterMask, 128)).toBeGreaterThanOrEqual(3);
    expect(countMajorIslands(sixIslandWorld.data.waterMask, 128)).toBeGreaterThanOrEqual(4);
  });

  it('strictly floods lowlands when seaLevel rises and exposes shelves when lowered', () => {
    const base = {
      ...DEFAULT_WORLD_CONFIG,
      general: { ...DEFAULT_WORLD_CONFIG.general, seed: 'SEA-LEVEL-TEST', resolution: 128 as const },
      landmass: { ...DEFAULT_WORLD_CONFIG.landmass, landform: 'mountain-spine' as const },
    };

    const lowSea = generateWorld({ ...base, water: { ...base.water, seaLevel: 0.18 } });
    const midSea = generateWorld({ ...base, water: { ...base.water, seaLevel: 0.36 } });
    const highSea = generateWorld({ ...base, water: { ...base.water, seaLevel: 0.58 } });

    expect(midSea.metadata.waterCoverage).toBeGreaterThan(lowSea.metadata.waterCoverage + 0.1);
    expect(highSea.metadata.waterCoverage).toBeGreaterThan(midSea.metadata.waterCoverage + 0.15);
    expect(highSea.metadata.maximumElevation).toBeLessThan(lowSea.metadata.maximumElevation);
  });

  it('reliably generates rivers and inland lakes across diverse seeds when enabled', () => {
    const seeds = ['RIVER-A', 'RIVER-B', 'RIVER-C', 'RIVER-D', 'RIVER-E'];

    for (const seed of seeds) {
      const base = {
        ...DEFAULT_WORLD_CONFIG,
        general: { ...DEFAULT_WORLD_CONFIG.general, seed, resolution: 128 as const },
        landmass: { ...DEFAULT_WORLD_CONFIG.landmass, landform: 'mountain-spine' as const },
      };

      const dry = generateWorld({
        ...base,
        water: { seaLevel: 0.35, lakeFrequency: 0, riverIntensity: 0 },
      });
      const riversOnly = generateWorld({
        ...base,
        water: { seaLevel: 0.35, lakeFrequency: 0, riverIntensity: 0.65 },
      });
      const lakesOnly = generateWorld({
        ...base,
        water: { seaLevel: 0.35, lakeFrequency: 0.65, riverIntensity: 0 },
      });

      const dryCount = dry.data.waterMask.filter((v) => v === 3).length;
      const riverCount = riversOnly.data.waterMask.filter((v) => v === 3).length;
      const lakeCount = lakesOnly.data.waterMask.filter((v) => v === 3).length;

      expect(dryCount, `${seed} dry`).toBe(0);
      expect(riverCount, `${seed} rivers`).toBeGreaterThan(25);
      expect(lakeCount, `${seed} lakes`).toBeGreaterThan(15);
    }
  });

  it('uses pure organic seed-driven geography in Auto mode without rolling rigid templates', () => {
    const world = generateWorld({
      ...DEFAULT_WORLD_CONFIG,
      general: { ...DEFAULT_WORLD_CONFIG.general, seed: 'ORGANIC-AUTO', resolution: 128 },
      landmass: { ...DEFAULT_WORLD_CONFIG.landmass, landform: 'auto', islandCount: 3 },
    });

    expect(world.metadata.resolvedLandform).toBe('organic');
    expect(world.metadata.landCoverage).toBeGreaterThan(0.08);
    expect(world.metadata.waterCoverage).toBeGreaterThan(0.2);
  });
});
