import { describe, expect, it } from 'vitest';
import {
  migrateWorldConfig,
  parseImportedWorldConfigJson,
  serializeWorldConfig,
} from '@terra/serialization';
import { DEFAULT_WORLD_CONFIG, ENGINE_VERSION } from '@terra/world-config';

describe('world configuration serialization and import', () => {
  it('round-trips a versioned WorldConfig JSON cleanly', () => {
    const envelope = serializeWorldConfig(DEFAULT_WORLD_CONFIG, 'Caldera Study');
    const json = JSON.stringify(envelope);
    const parsed = parseImportedWorldConfigJson(json);

    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.name).toBe('Caldera Study');
    expect(parsed.engineVersionMatches).toBe(true);
    expect(parsed.sourceEngineVersion).toBe(ENGINE_VERSION);
    expect(parsed.config).toEqual(DEFAULT_WORLD_CONFIG);
  });

  it('migrates partial legacy configs onto defaults and flags engine version mismatches', () => {
    const legacy = JSON.stringify({
      terraFormat: 'terra-world-config',
      configSchemaVersion: 1,
      engineVersion: '0.0.9',
      name: 'Old Island',
      config: {
        general: { seed: 'LEGACY-99', resolution: 256 },
        water: { seaLevel: 0.42 },
      },
    });

    const parsed = parseImportedWorldConfigJson(legacy);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.engineVersionMatches).toBe(false);
    expect(parsed.config.general.seed).toBe('LEGACY-99');
    expect(parsed.config.water.seaLevel).toBe(0.42);
    expect(parsed.config.terrain.elevationScale).toBe(DEFAULT_WORLD_CONFIG.terrain.elevationScale);
    expect(parsed.config.rendering.weatherMode).toBe(DEFAULT_WORLD_CONFIG.rendering.weatherMode);
    expect(parsed.config.rendering.fogDensity).toBe(DEFAULT_WORLD_CONFIG.rendering.fogDensity);
  });

  it('rejects malformed JSON and out-of-range parameters safely', () => {
    const badJson = parseImportedWorldConfigJson('{ not valid json');
    expect(badJson.ok).toBe(false);

    const outOfRange = parseImportedWorldConfigJson(
      JSON.stringify({
        terraFormat: 'terra-world-config',
        config: {
          general: { seed: 'VALID', resolution: 999 },
        },
      })
    );
    expect(outOfRange.ok).toBe(false);
  });

  it('throws cleanly when migrating non-object payloads', () => {
    expect(() => migrateWorldConfig(null)).toThrow();
    expect(() => migrateWorldConfig([])).toThrow();
  });
});
