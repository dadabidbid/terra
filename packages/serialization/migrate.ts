import {
  CONFIG_SCHEMA_VERSION,
  DEFAULT_WORLD_CONFIG,
  ENGINE_VERSION,
  validateWorldConfig,
  type WorldConfig,
} from '@terra/world-config';

export interface SerializedWorldConfigEnvelope {
  terraFormat: 'terra-world-config';
  configSchemaVersion: number;
  engineVersion: string;
  exportedAt: string;
  name: string;
  config: WorldConfig;
}

export interface ParsedConfigImport {
  ok: true;
  name: string;
  config: WorldConfig;
  sourceEngineVersion: string;
  engineVersionMatches: boolean;
}

export interface ParsedConfigError {
  ok: false;
  error: string;
}

export type ParseConfigResult = ParsedConfigImport | ParsedConfigError;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Merges a partial or legacy config cleanly onto DEFAULT_WORLD_CONFIG.
 */
export function migrateWorldConfig(
  raw: unknown,
  schemaVersion = CONFIG_SCHEMA_VERSION
): WorldConfig {
  if (!isRecord(raw)) {
    throw new Error('Configuration payload must be a JSON object.');
  }

  // Schema v1 merge (future migrations v1->v2 hook in here)
  void schemaVersion;

  const g = isRecord(raw.general) ? raw.general : {};
  const l = isRecord(raw.landmass) ? raw.landmass : {};
  const t = isRecord(raw.terrain) ? raw.terrain : {};
  const er = isRecord(t.erosion) ? t.erosion : {};
  const c = isRecord(raw.climate) ? raw.climate : {};
  const w = isRecord(raw.water) ? raw.water : {};
  const r = isRecord(raw.rendering) ? raw.rendering : {};
  const lt = isRecord(r.lighting) ? r.lighting : {};

  return {
    general: { ...DEFAULT_WORLD_CONFIG.general, ...g } as WorldConfig['general'],
    landmass: { ...DEFAULT_WORLD_CONFIG.landmass, ...l } as WorldConfig['landmass'],
    terrain: {
      ...DEFAULT_WORLD_CONFIG.terrain,
      ...t,
      erosion: {
        ...DEFAULT_WORLD_CONFIG.terrain.erosion,
        ...er,
      },
    } as WorldConfig['terrain'],
    climate: { ...DEFAULT_WORLD_CONFIG.climate, ...c } as WorldConfig['climate'],
    water: { ...DEFAULT_WORLD_CONFIG.water, ...w } as WorldConfig['water'],
    rendering: {
      ...DEFAULT_WORLD_CONFIG.rendering,
      ...r,
      lighting: {
        ...DEFAULT_WORLD_CONFIG.rendering.lighting,
        ...lt,
      },
    } as WorldConfig['rendering'],
  };
}

export function serializeWorldConfig(
  config: WorldConfig,
  name: string
): SerializedWorldConfigEnvelope {
  return {
    terraFormat: 'terra-world-config',
    configSchemaVersion: CONFIG_SCHEMA_VERSION,
    engineVersion: ENGINE_VERSION,
    exportedAt: new Date().toISOString(),
    name: name.trim() || 'Untitled World',
    config,
  };
}

export function parseImportedWorldConfigJson(rawText: string): ParseConfigResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return { ok: false, error: 'File is not valid JSON.' };
  }

  if (!isRecord(parsed)) {
    return { ok: false, error: 'JSON root must be an object.' };
  }

  // Accept either a versioned Terra envelope or a bare WorldConfig object
  const isEnvelope = parsed.terraFormat === 'terra-world-config' && isRecord(parsed.config);
  const rawConfig = isEnvelope ? parsed.config : parsed;
  const schemaVersion =
    typeof parsed.configSchemaVersion === 'number'
      ? parsed.configSchemaVersion
      : CONFIG_SCHEMA_VERSION;
  const sourceEngineVersion =
    typeof parsed.engineVersion === 'string' ? parsed.engineVersion : ENGINE_VERSION;
  const name =
    typeof parsed.name === 'string' && parsed.name.trim().length > 0
      ? parsed.name.trim()
      : 'Imported World';

  try {
    const config = migrateWorldConfig(rawConfig, schemaVersion);
    const validation = validateWorldConfig(config);
    if (!validation.valid) {
      const first = validation.issues[0];
      return {
        ok: false,
        error: `Invalid parameter at ${first?.path ?? 'config'}: ${first?.message ?? 'invalid value'}`,
      };
    }

    return {
      ok: true,
      name,
      config,
      sourceEngineVersion,
      engineVersionMatches: sourceEngineVersion === ENGINE_VERSION,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Unable to parse world configuration.',
    };
  }
}
