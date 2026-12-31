import {
  CONFIG_SCHEMA_VERSION,
  ENGINE_VERSION,
  type GeneratedWorldData,
  type World,
  type WorldConfig,
  type WorldMetadata,
} from '@terra/world-config';
import { migrateWorldConfig } from './migrate';

const DB_NAME = 'terra-studio-db';
const DB_VERSION = 1;
const STORE_WORLDS = 'worlds';
const STORE_LAYERS = 'world-layers';
const STORE_THUMBS = 'world-thumbnails';

interface StoredLayerRecord {
  worldId: string;
  generationVersion: string;
  resolution: number;
  heightmap: ArrayBuffer;
  waterMask: ArrayBuffer;
  temperatureMap: ArrayBuffer;
  moistureMap: ArrayBuffer;
  biomeMap: ArrayBuffer;
}

interface StoredThumbRecord {
  worldId: string;
  blob: Blob;
}

export interface WorldListItem {
  world: World;
  thumbnailUrl?: string;
}

export interface LoadedWorldBundle {
  world: World;
  cachedData: GeneratedWorldData | null;
  engineVersionMatches: boolean;
}

function createWorldId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `world-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is unavailable in this browser environment.'));
      return;
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_WORLDS)) {
        const store = db.createObjectStore(STORE_WORLDS, { keyPath: 'id' });
        store.createIndex('updatedAt', 'updatedAt', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_LAYERS)) {
        db.createObjectStore(STORE_LAYERS, { keyPath: 'worldId' });
      }
      if (!db.objectStoreNames.contains(STORE_THUMBS)) {
        db.createObjectStore(STORE_THUMBS, { keyPath: 'worldId' });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error('Failed to open local IndexedDB database.'));
  });
}

function requestToPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB request failed.'));
  });
}

function transactionComplete(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed.'));
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted.'));
  });
}

function copyBuffer(view: ArrayBufferView): ArrayBuffer {
  const out = new ArrayBuffer(view.byteLength);
  new Uint8Array(out).set(new Uint8Array(view.buffer, view.byteOffset, view.byteLength));
  return out;
}

export async function listSavedWorlds(): Promise<World[]> {
  const db = await openDatabase();
  try {
    const tx = db.transaction(STORE_WORLDS, 'readonly');
    const records = (await requestToPromise(tx.objectStore(STORE_WORLDS).getAll())) as World[];
    return records
      .filter((r) => r && typeof r.id === 'string' && r.config)
      .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
  } finally {
    db.close();
  }
}

export async function loadWorldThumbnail(worldId: string): Promise<Blob | null> {
  const db = await openDatabase();
  try {
    const tx = db.transaction(STORE_THUMBS, 'readonly');
    const record = (await requestToPromise(
      tx.objectStore(STORE_THUMBS).get(worldId)
    )) as StoredThumbRecord | undefined;
    return record?.blob ?? null;
  } finally {
    db.close();
  }
}

export async function saveWorldToDb(params: {
  id?: string;
  name: string;
  config: WorldConfig;
  metadata: WorldMetadata;
  data?: GeneratedWorldData | null;
  thumbnail?: Blob | null;
  createdAt?: string;
}): Promise<{ world: World; layersCached: boolean }> {
  const now = new Date().toISOString();
  const world: World = {
    id: params.id ?? createWorldId(),
    name: params.name.trim() || 'Untitled World',
    generationVersion: ENGINE_VERSION,
    configSchemaVersion: CONFIG_SCHEMA_VERSION,
    config: params.config,
    metadata: params.metadata,
    createdAt: params.createdAt ?? now,
    updatedAt: now,
  };

  const db = await openDatabase();
  try {
    // 1. Always persist lightweight World metadata + config first
    const metaTx = db.transaction(STORE_WORLDS, 'readwrite');
    metaTx.objectStore(STORE_WORLDS).put(world);
    await transactionComplete(metaTx);

    // 2. Optionally store preview thumbnail
    if (params.thumbnail) {
      try {
        const thumbTx = db.transaction(STORE_THUMBS, 'readwrite');
        const thumbRec: StoredThumbRecord = { worldId: world.id, blob: params.thumbnail };
        thumbTx.objectStore(STORE_THUMBS).put(thumbRec);
        await transactionComplete(thumbTx);
      } catch {
        // Non-critical if thumbnail cache hits quota
      }
    }

    // 3. Cache binary typed-array layers separately (avoiding JSON serialization)
    let layersCached = false;
    if (params.data) {
      try {
        const layerTx = db.transaction(STORE_LAYERS, 'readwrite');
        const layerRec: StoredLayerRecord = {
          worldId: world.id,
          generationVersion: ENGINE_VERSION,
          resolution: params.data.resolution,
          heightmap: copyBuffer(params.data.heightmap),
          waterMask: copyBuffer(params.data.waterMask),
          temperatureMap: copyBuffer(params.data.temperatureMap),
          moistureMap: copyBuffer(params.data.moistureMap),
          biomeMap: copyBuffer(params.data.biomeMap),
        };
        layerTx.objectStore(STORE_LAYERS).put(layerRec);
        await transactionComplete(layerTx);
        layersCached = true;
      } catch {
        // QuotaExceededError fallback: world config is still safely saved and reproducible!
        layersCached = false;
      }
    }

    return { world, layersCached };
  } finally {
    db.close();
  }
}

export async function loadWorldFromDb(worldId: string): Promise<LoadedWorldBundle | null> {
  const db = await openDatabase();
  try {
    const tx = db.transaction([STORE_WORLDS, STORE_LAYERS], 'readonly');
    const rawWorld = (await requestToPromise(
      tx.objectStore(STORE_WORLDS).get(worldId)
    )) as World | undefined;

    if (!rawWorld || !rawWorld.config) return null;

    const migratedConfig = migrateWorldConfig(rawWorld.config, rawWorld.configSchemaVersion);
    const world: World = { ...rawWorld, config: migratedConfig };
    const engineVersionMatches = world.generationVersion === ENGINE_VERSION;

    let cachedData: GeneratedWorldData | null = null;
    if (engineVersionMatches) {
      const layerRec = (await requestToPromise(
        tx.objectStore(STORE_LAYERS).get(worldId)
      )) as StoredLayerRecord | undefined;

      if (layerRec && layerRec.generationVersion === ENGINE_VERSION) {
        cachedData = {
          resolution: layerRec.resolution,
          heightmap: new Float32Array(layerRec.heightmap),
          waterMask: new Uint8Array(layerRec.waterMask),
          temperatureMap: new Float32Array(layerRec.temperatureMap),
          moistureMap: new Float32Array(layerRec.moistureMap),
          biomeMap: new Uint8Array(layerRec.biomeMap),
        };
      }
    }

    return { world, cachedData, engineVersionMatches };
  } finally {
    db.close();
  }
}

export async function duplicateWorldInDb(worldId: string): Promise<World | null> {
  const bundle = await loadWorldFromDb(worldId);
  if (!bundle) return null;

  const thumb = await loadWorldThumbnail(worldId);
  const { world } = await saveWorldToDb({
    name: `${bundle.world.name} (Copy)`,
    config: bundle.world.config,
    metadata: bundle.world.metadata,
    data: bundle.cachedData,
    thumbnail: thumb,
  });
  return world;
}

export async function deleteWorldFromDb(worldId: string): Promise<void> {
  const db = await openDatabase();
  try {
    const tx = db.transaction([STORE_WORLDS, STORE_LAYERS, STORE_THUMBS], 'readwrite');
    tx.objectStore(STORE_WORLDS).delete(worldId);
    tx.objectStore(STORE_LAYERS).delete(worldId);
    tx.objectStore(STORE_THUMBS).delete(worldId);
    await transactionComplete(tx);
  } finally {
    db.close();
  }
}
