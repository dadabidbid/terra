'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BIOME_IDS,
  BIOME_REGISTRY,
  Heightmap,
  applySculptOverridesToWorld,
  classifyBiomeMap,
  cloneSculptOverrides,
  createSculptOverrides,
  generateProceduralSettlements,
  hasSculptEdits,
  hashSeed,
  resampleSculptOverrides,
  type SculptOverrides,
  type SculptTool,
  type SettlementKind,
} from '@terra/core';
import { captureCanvasPngBlob } from '@terra/export';
import { loadWorldFromDb, saveWorldToDb } from '@terra/serialization';
import {
  DEFAULT_WORLD_CONFIG,
  ENGINE_VERSION,
  WORLD_PRESETS,
  type HeightmapResolution,
  type LandformArchetype,
  type ResolvedLandform,
  type StudioBackdrop,
  type TerrainMaterialStyle,
  type ViewMode,
  type VisualQuality,
  type WaterAppearance,
  type WeatherMode,
  type WorldConfig,
} from '@terra/world-config';
import type { SculptSettings, ViewportProbe } from '@/components/viewport/TerrainScene';
import { ViewportErrorBoundary } from '@/components/viewport/ViewportErrorBoundary';
import { useWorldGenerator } from '@/hooks/useWorldGenerator';
import { ExportDialog } from './ExportDialog';
import { ProjectsDrawer } from './ProjectsDrawer';
import { AtelierOptionList, AtelierSlider, AtelierToggle } from './StudioControls';

const TerrainViewport = dynamic(
  () => import('@/components/viewport/TerrainViewport').then((mod) => mod.TerrainViewport),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-screen w-screen items-center justify-center bg-[#c7d6e6] font-editorial text-xl tracking-[0.2em] text-[var(--terra-java)] italic">
        Preparing Terra Atelier…
      </div>
    ),
  }
);

type StudioTab = 'world' | 'landmass' | 'terrain' | 'climate' | 'water' | 'scene';

const STUDIO_TABS: readonly { id: StudioTab; label: string; title: string }[] = [
  { id: 'world', label: 'World', title: 'World & Presets' },
  { id: 'landmass', label: 'Landmass', title: 'Landmass & Form' },
  { id: 'terrain', label: 'Terrain', title: 'Relief & Erosion' },
  { id: 'climate', label: 'Climate', title: 'Climate & Biomes' },
  { id: 'water', label: 'Water', title: 'Sea, Rivers & Lakes' },
  { id: 'scene', label: 'Atmosphere', title: 'Light & Atmosphere' },
];

const RESOLUTIONS: readonly { id: `${HeightmapResolution}`; label: string }[] = [
  { id: '128', label: '128²' },
  { id: '256', label: '256²' },
  { id: '512', label: '512²' },
  { id: '1024', label: '1024²' },
];

const SEED_PREFIXES = ['CALDERA', 'ATOL', 'MASSIF', 'FJORD', 'BOREAL', 'VERDANT', 'MESA'];

const LANDFORM_OPTIONS: readonly { id: LandformArchetype; label: string }[] = [
  { id: 'auto', label: 'Auto · Organic' },
  { id: 'coastal-plains', label: 'Coastal Plains' },
  { id: 'solitary-peak', label: 'Solitary Peak' },
  { id: 'twin-peaks', label: 'Twin Peaks' },
  { id: 'caldera-lake', label: 'Caldera Lake' },
  { id: 'river-valley', label: 'River Valley' },
  { id: 'mountain-spine', label: 'Mountain Spine' },
  { id: 'terraced-plateaus', label: 'Plateaus' },
];

const LANDFORM_LABELS: Record<ResolvedLandform, string> = {
  organic: 'Seed-Driven Organic',
  'coastal-plains': 'Coastal Plains',
  'solitary-peak': 'Solitary Peak',
  'twin-peaks': 'Twin Peaks',
  'caldera-lake': 'Caldera & Inner Isle',
  'river-valley': 'River Valley',
  'mountain-spine': 'Mountain Spine',
  'terraced-plateaus': 'Terraced Plateaus',
};

const BIOME_HEX_BY_NAME: Record<string, string> = Object.fromEntries(
  BIOME_REGISTRY.map((b) => [b.name, b.hex])
);

function getGenerationSignature(cfg: WorldConfig): string {
  return JSON.stringify({
    general: cfg.general,
    landmass: cfg.landmass,
    terrain: cfg.terrain,
    climate: cfg.climate,
    water: cfg.water,
  });
}

export function StudioShell() {
  const searchParams = useSearchParams();
  const presetParam = searchParams.get('preset');

  const initialPreset = useMemo(
    () => WORLD_PRESETS.find((p) => p.id === presetParam) ?? null,
    [presetParam]
  );

  const [activeWorldId, setActiveWorldId] = useState<string | null>(null);
  const [activeWorldCreatedAt, setActiveWorldCreatedAt] = useState<string | undefined>(undefined);
  const [worldName, setWorldName] = useState(
    initialPreset ? initialPreset.name : 'Terra Study I'
  );
  const [config, setConfig] = useState<WorldConfig>(
    initialPreset ? initialPreset.config : DEFAULT_WORLD_CONFIG
  );

  // Floating atelier sheet: null = pure full-bleed 3D canvas!
  const [openTab, setOpenTab] = useState<StudioTab | null>(null);
  const [monographOpen, setMonographOpen] = useState(false);
  const [turntable, setTurntable] = useState(false);
  const [showcaseMode, setShowcaseMode] = useState(false);

  const [autoRegenerate, setAutoRegenerate] = useState(true);
  const [seedCounter, setSeedCounter] = useState(1);
  const [probe, setProbe] = useState<ViewportProbe | null>(null);

  const [projectsOpen, setProjectsOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [saveState, setSaveState] = useState<'unsaved' | 'saving' | 'saved'>('unsaved');
  const [notice, setNotice] = useState<string | null>(null);
  const [viewportCanvas, setViewportCanvas] = useState<HTMLCanvasElement | null>(null);

  const [sculpt, setSculpt] = useState<SculptSettings>({
    enabled: false,
    tool: 'raise',
    radius: 0.08,
    strength: 0.45,
  });
  const [sculptRevision, setSculptRevision] = useState(0);
  const sculptOverridesRef = useRef<SculptOverrides | null>(null);
  const sculptUndoStackRef = useRef<SculptOverrides[]>([]);
  const lastAppliedWorldRef = useRef<object | null>(null);
  const baseHeightmapSnapshotRef = useRef<Float32Array | null>(null);
  const baseWaterMaskSnapshotRef = useRef<Uint8Array | null>(null);
  const [undoCount, setUndoCount] = useState(0);
  const [hasEdits, setHasEdits] = useState(false);

  const { worldData, metadata, isGenerating, progress, error, generate, hydrate, cancel } =
    useWorldGenerator();
  const [generatedSignature, setGeneratedSignature] = useState<string>('');
  const hydratedSkipRef = useRef<string | null>(null);

  const backdrop = config.rendering.studioBackdrop ?? 'cerulean';
  const isLight = backdrop !== 'nocturne';

  const showNotice = useCallback((message: string) => {
    setNotice(message);
  }, []);

  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(() => setNotice(null), 3800);
    return () => window.clearTimeout(t);
  }, [notice]);

  useEffect(() => {
    if (!initialPreset) return;
    setActiveWorldId(null);
    setActiveWorldCreatedAt(undefined);
    setWorldName(initialPreset.name);
    setConfig(initialPreset.config);
    setSaveState('unsaved');
  }, [initialPreset]);

  const generationSignature = useMemo(() => getGenerationSignature(config), [config]);
  const needsRegeneration =
    generatedSignature !== '' && generationSignature !== generatedSignature && !isGenerating;

  useEffect(() => {
    if (hydratedSkipRef.current === generationSignature) {
      hydratedSkipRef.current = null;
      return;
    }

    const isInitialBoot = generatedSignature === '';
    if (generationSignature === generatedSignature) return;

    if (!isInitialBoot && (!autoRegenerate || config.general.resolution >= 1024)) {
      return;
    }

    const delayMs = isInitialBoot ? 0 : config.general.resolution >= 512 ? 320 : 140;
    const timer = window.setTimeout(() => {
      setGeneratedSignature(generationSignature);
      generate(config);
    }, delayMs);

    return () => window.clearTimeout(timer);
  }, [generationSignature, generatedSignature, autoRegenerate, config, generate]);

  const triggerManualGenerate = useCallback(() => {
    setGeneratedSignature(generationSignature);
    generate(config);
  }, [generationSignature, config, generate]);

  const updateConfig = useCallback((updater: (prev: WorldConfig) => WorldConfig) => {
    setConfig(updater);
    setSaveState('unsaved');
  }, []);

  const clearAllSculptEdits = useCallback(
    (showToast = false) => {
      sculptOverridesRef.current = null;
      sculptUndoStackRef.current = [];
      setUndoCount(0);
      setHasEdits(false);
      if (worldData && baseHeightmapSnapshotRef.current && baseWaterMaskSnapshotRef.current) {
        if (worldData.heightmap.length === baseHeightmapSnapshotRef.current.length) {
          worldData.heightmap.set(baseHeightmapSnapshotRef.current);
          worldData.waterMask.set(baseWaterMaskSnapshotRef.current);
          setSculptRevision((r) => r + 1);
        }
      }
      if (showToast) showNotice('Cleared manual sculpt edits.');
    },
    [worldData, showNotice]
  );

  // Re-apply non-destructive sculpt edits automatically on top of regenerated worlds
  useEffect(() => {
    if (!worldData || !metadata) return;
    if (lastAppliedWorldRef.current === worldData) return;
    lastAppliedWorldRef.current = worldData;

    baseHeightmapSnapshotRef.current = new Float32Array(worldData.heightmap);
    baseWaterMaskSnapshotRef.current = new Uint8Array(worldData.waterMask);

    if (!sculptOverridesRef.current) {
      sculptOverridesRef.current = createSculptOverrides(worldData.resolution);
      return;
    }

    if (sculptOverridesRef.current.resolution !== worldData.resolution) {
      sculptOverridesRef.current = resampleSculptOverrides(
        sculptOverridesRef.current,
        worldData.resolution
      );
    }

    if (!hasSculptEdits(sculptOverridesRef.current)) return;

    const overrides = sculptOverridesRef.current;
    applySculptOverridesToWorld(
      worldData.heightmap,
      worldData.waterMask,
      worldData.resolution,
      overrides,
      config.water.seaLevel
    );

    for (let i = 0; i < overrides.foliagePaint.length; i += 1) {
      if (overrides.foliagePaint[i] === 1 && worldData.waterMask[i] === 0) {
        worldData.moistureMap[i] = Math.max(worldData.moistureMap[i] ?? 0.5, 0.72);
      }
    }

    const { biomeMap, distribution } = classifyBiomeMap(
      worldData.heightmap,
      worldData.waterMask,
      worldData.temperatureMap,
      worldData.moistureMap,
      config.water.seaLevel
    );
    worldData.biomeMap.set(biomeMap);

    const hm = new Heightmap(worldData.resolution, worldData.heightmap);
    const stats = hm.computeStats(config.water.seaLevel, config.terrain.elevationScale);
    let waterCells = 0;
    for (let i = 0; i < worldData.waterMask.length; i += 1) {
      if ((worldData.waterMask[i] ?? 0) > 0) waterCells += 1;
    }
    const waterCoverage = waterCells / worldData.waterMask.length;

    setSculptRevision((r) => r + 1);
    hydrate(worldData, {
      ...metadata,
      minimumElevation: Math.round(stats.minMeters),
      maximumElevation: Math.round(stats.maxMeters),
      averageElevation: Math.round(stats.meanMeters),
      landCoverage: Number((1 - waterCoverage).toFixed(4)),
      waterCoverage: Number(waterCoverage.toFixed(4)),
      biomeDistribution: distribution,
    });
  }, [worldData, metadata, config.water.seaLevel, config.terrain.elevationScale, hydrate]);

  const handleSculptStrokeStart = useCallback(() => {
    if (!worldData) return;
    if (
      !sculptOverridesRef.current ||
      sculptOverridesRef.current.resolution !== worldData.resolution
    ) {
      sculptOverridesRef.current = createSculptOverrides(worldData.resolution);
    }
    const stack = sculptUndoStackRef.current;
    stack.push(cloneSculptOverrides(sculptOverridesRef.current));
    if (stack.length > 15) stack.shift();
    setUndoCount(stack.length);
  }, [worldData]);

  const handleSculptStrokeStep = useCallback(() => {
    setSculptRevision((r) => r + 1);
  }, []);

  const recomputeSculptedMetadata = useCallback(() => {
    if (!worldData || !metadata) return;
    const seaLevel = config.water.seaLevel;
    const shallow = Math.max(0, seaLevel - 0.1);
    const overrides = sculptOverridesRef.current;
    const hm = new Heightmap(worldData.resolution, worldData.heightmap);

    let waterCells = 0;
    for (let i = 0; i < worldData.heightmap.length; i += 1) {
      const h = worldData.heightmap[i] ?? 0;
      const wp = overrides?.waterPaint[i] ?? 0;
      if (wp === 1) {
        worldData.waterMask[i] = h <= shallow ? 2 : 3;
        waterCells += 1;
      } else if (h <= shallow) {
        worldData.waterMask[i] = 2;
        waterCells += 1;
      } else if (h <= seaLevel) {
        worldData.waterMask[i] = 1;
        waterCells += 1;
      } else if (worldData.waterMask[i] === 3) {
        waterCells += 1;
      } else {
        worldData.waterMask[i] = 0;
      }
    }

    const { biomeMap, distribution } = classifyBiomeMap(
      worldData.heightmap,
      worldData.waterMask,
      worldData.temperatureMap,
      worldData.moistureMap,
      seaLevel
    );
    worldData.biomeMap.set(biomeMap);
    if (overrides) {
      for (let i = 0; i < overrides.foliagePaint.length; i += 1) {
        if (overrides.foliagePaint[i] === 1 && worldData.waterMask[i] === 0) {
          worldData.biomeMap[i] = BIOME_IDS.TEMPERATE_FOREST;
        }
      }
    }

    const stats = hm.computeStats(seaLevel, config.terrain.elevationScale);
    const waterCoverage = waterCells / worldData.heightmap.length;

    setHasEdits(hasSculptEdits(overrides));
    setSculptRevision((r) => r + 1);
    hydrate(worldData, {
      ...metadata,
      minimumElevation: Math.round(stats.minMeters),
      maximumElevation: Math.round(stats.maxMeters),
      averageElevation: Math.round(stats.meanMeters),
      landCoverage: Number((1 - waterCoverage).toFixed(4)),
      waterCoverage: Number(waterCoverage.toFixed(4)),
      biomeDistribution: distribution,
    });
    setSaveState('unsaved');
  }, [worldData, metadata, config.water.seaLevel, config.terrain.elevationScale, hydrate]);

  const handleSculptUndo = useCallback(() => {
    if (!worldData || !baseHeightmapSnapshotRef.current || !baseWaterMaskSnapshotRef.current) return;
    const prevOverrides = sculptUndoStackRef.current.pop();
    if (!prevOverrides) {
      setUndoCount(0);
      return;
    }

    sculptOverridesRef.current =
      prevOverrides.resolution === worldData.resolution
        ? prevOverrides
        : resampleSculptOverrides(prevOverrides, worldData.resolution);

    worldData.heightmap.set(baseHeightmapSnapshotRef.current);
    worldData.waterMask.set(baseWaterMaskSnapshotRef.current);
    applySculptOverridesToWorld(
      worldData.heightmap,
      worldData.waterMask,
      worldData.resolution,
      sculptOverridesRef.current,
      config.water.seaLevel
    );

    setUndoCount(sculptUndoStackRef.current.length);
    recomputeSculptedMetadata();
    showNotice('Undid last sculpt stroke.');
  }, [worldData, config.water.seaLevel, recomputeSculptedMetadata, showNotice]);

  const handleViewMode = useCallback((viewMode: ViewMode) => {
    setConfig((prev) => ({
      ...prev,
      rendering: { ...prev.rendering, viewMode },
    }));
  }, []);

  const handleBackdropChange = useCallback((studioBackdrop: StudioBackdrop) => {
    setConfig((prev) => ({
      ...prev,
      rendering: { ...prev.rendering, studioBackdrop },
    }));
  }, []);

  const handleToggleTurntable = useCallback(() => {
    setTurntable((prev) => {
      const next = !prev;
      if (next) {
        setSculpt((s) => (s.enabled ? { ...s, enabled: false } : s));
      }
      return next;
    });
  }, []);

  const handleToggleShowcase = useCallback(() => {
    setShowcaseMode((prev) => {
      const next = !prev;
      if (next) {
        setOpenTab(null);
        setMonographOpen(false);
        setSculpt((s) => (s.enabled ? { ...s, enabled: false } : s));
      }
      return next;
    });
  }, []);

  const handleSaveWorld = async () => {
    if (!metadata) return;
    setSaveState('saving');
    try {
      const thumb = viewportCanvas ? await captureCanvasPngBlob(viewportCanvas) : null;
      const { world, layersCached } = await saveWorldToDb({
        id: activeWorldId ?? undefined,
        createdAt: activeWorldCreatedAt,
        name: worldName,
        config,
        metadata,
        data: worldData,
        thumbnail: thumb,
      });
      setActiveWorldId(world.id);
      setActiveWorldCreatedAt(world.createdAt);
      setSaveState('saved');
      showNotice(
        layersCached
          ? `Saved “${world.name}” to your local archive.`
          : `Saved “${world.name}” configuration.`
      );
    } catch (err) {
      setSaveState('unsaved');
      showNotice(err instanceof Error ? err.message : 'Unable to save world.');
    }
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        if (metadata && saveState !== 'saving') void handleSaveWorld();
        return;
      }

      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z') {
        if (sculptUndoStackRef.current.length > 0) {
          event.preventDefault();
          handleSculptUndo();
        }
        return;
      }

      if (event.key === 'Escape') {
        setProjectsOpen(false);
        setExportOpen(false);
        setOpenTab(null);
        setShowcaseMode(false);
        return;
      }

      const target = event.target as HTMLElement | null;
      const isTyping =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT';
      if (isTyping || event.metaKey || event.ctrlKey || event.altKey) return;

      const key = event.key.toLowerCase();
      if (key === 'g') triggerManualGenerate();
      else if (key === 't') handleToggleTurntable();
      else if (key === 'h') handleToggleShowcase();
      else if (key === '1') handleViewMode('biome');
      else if (key === '2') handleViewMode('elevation');
      else if (key === '3') handleViewMode('temperature');
      else if (key === '4') handleViewMode('moisture');
      else if (key === '5') handleViewMode('wireframe');
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    metadata,
    saveState,
    triggerManualGenerate,
    handleViewMode,
    handleSculptUndo,
    handleToggleTurntable,
    handleToggleShowcase,
  ]);

  const applyPreset = (presetId: string) => {
    const found = WORLD_PRESETS.find((p) => p.id === presetId);
    if (!found) return;
    clearAllSculptEdits(false);
    setActiveWorldId(null);
    setActiveWorldCreatedAt(undefined);
    setWorldName(found.name);
    setConfig((prev) => ({
      ...found.config,
      rendering: {
        ...found.config.rendering,
        studioBackdrop: prev.rendering.studioBackdrop,
      },
    }));
    setSaveState('unsaved');
  };

  const handleNewWorld = () => {
    clearAllSculptEdits(false);
    const nextIdx = seedCounter + 1;
    setSeedCounter(nextIdx);
    const prefix = SEED_PREFIXES[nextIdx % SEED_PREFIXES.length] ?? 'TERRA';
    const numeric = ((hashSeed(`NEW::${nextIdx}::${config.general.seed}`) % 9000) + 1000).toString();
    setActiveWorldId(null);
    setActiveWorldCreatedAt(undefined);
    setWorldName(`Terra Study ${nextIdx}`);
    setConfig((prev) => ({
      ...DEFAULT_WORLD_CONFIG,
      general: { ...DEFAULT_WORLD_CONFIG.general, seed: `${prefix}-${numeric}` },
      rendering: {
        ...DEFAULT_WORLD_CONFIG.rendering,
        studioBackdrop: prev.rendering.studioBackdrop,
      },
    }));
    setSaveState('unsaved');
    showNotice('Opened a fresh world canvas.');
  };

  const cycleSeed = () => {
    clearAllSculptEdits(false);
    const nextIdx = seedCounter + 1;
    setSeedCounter(nextIdx);
    const prefix = SEED_PREFIXES[nextIdx % SEED_PREFIXES.length] ?? 'TERRA';
    const numeric = ((hashSeed(`${config.general.seed}::${nextIdx}`) % 9000) + 1000).toString();
    updateConfig((prev) => ({
      ...prev,
      general: { ...prev.general, seed: `${prefix}-${numeric}` },
    }));
  };

  const handleOpenSavedWorld = async (worldId: string) => {
    try {
      const bundle = await loadWorldFromDb(worldId);
      if (!bundle) {
        showNotice('Saved world could not be found.');
        return;
      }
      clearAllSculptEdits(false);
      const sig = getGenerationSignature(bundle.world.config);
      setActiveWorldId(bundle.world.id);
      setActiveWorldCreatedAt(bundle.world.createdAt);
      setWorldName(bundle.world.name);
      setSaveState('saved');

      if (bundle.cachedData && bundle.engineVersionMatches) {
        hydratedSkipRef.current = sig;
        setGeneratedSignature(sig);
        setConfig(bundle.world.config);
        hydrate(bundle.cachedData, bundle.world.metadata);
        showNotice(`Opened “${bundle.world.name}”.`);
      } else {
        setConfig(bundle.world.config);
        setGeneratedSignature(sig);
        generate(bundle.world.config);
        showNotice(`Reconstructed “${bundle.world.name}” for v${ENGINE_VERSION}.`);
      }
    } catch (err) {
      showNotice(err instanceof Error ? err.message : 'Unable to open saved world.');
    }
  };

  const handleImportConfig = (importedName: string, importedConfig: WorldConfig, warning?: string) => {
    clearAllSculptEdits(false);
    setActiveWorldId(null);
    setActiveWorldCreatedAt(undefined);
    setWorldName(importedName);
    const sig = getGenerationSignature(importedConfig);
    setConfig(importedConfig);
    setGeneratedSignature(sig);
    setSaveState('unsaved');
    generate(importedConfig);
    showNotice(warning ?? `Imported “${importedName}”.`);
  };

  const seedHashHex = useMemo(
    () => `0x${hashSeed(config.general.seed).toString(16).toUpperCase().padStart(8, '0')}`,
    [config.general.seed]
  );

  const topBiomes = useMemo(() => {
    if (!metadata) return [];
    return Object.entries(metadata.biomeDistribution)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6);
  }, [metadata]);

  const settlements = useMemo(() => {
    void sculptRevision;
    if (!worldData || !config.rendering.settlementsEnabled) return [];
    return generateProceduralSettlements(worldData, {
      seed: config.general.seed,
      seaLevel: config.water.seaLevel,
    });
  }, [
    worldData,
    config.general.seed,
    config.water.seaLevel,
    config.rendering.settlementsEnabled,
    sculptRevision,
  ]);

  const activeTabMeta = STUDIO_TABS.find((t) => t.id === openTab) ?? null;

  // Adaptive haute-couture chrome styling with guaranteed frosted contrast over dark water or bright sky
  const inkPrimary = isLight ? 'text-[var(--terra-java)]' : 'text-[var(--terra-cream)]';
  const inkMuted = isLight
    ? 'text-[var(--terra-java)]/76 hover:text-[var(--terra-java)]'
    : 'text-[var(--terra-cream)]/78 hover:text-[var(--terra-cream)]';
  const panelSurface = isLight
    ? 'border-[var(--terra-java)]/14 bg-[var(--terra-cream)]/90 text-[var(--terra-java)]'
    : 'border-[var(--terra-cream)]/16 bg-[var(--terra-java)]/86 text-[var(--terra-cream)]';
  const glassPill = isLight
    ? 'border-[var(--terra-java)]/12 bg-[var(--terra-cream)]/82 shadow-[0_8px_28px_rgba(35,24,21,0.09)] backdrop-blur-xl'
    : 'border-[var(--terra-cream)]/15 bg-[var(--terra-java)]/80 shadow-[0_8px_28px_rgba(0,0,0,0.32)] backdrop-blur-xl';
  const topScrim =
    backdrop === 'cerulean'
      ? 'from-[#c7d6e6]/55'
      : backdrop === 'parchment'
        ? 'from-[#ede5c8]/55'
        : 'from-[#1c1311]/65';
  const hairline = isLight ? 'border-[var(--terra-java)]/12' : 'border-[var(--terra-cream)]/14';
  const activeBar = isLight ? 'bg-[var(--terra-sceptre)]' : 'bg-[var(--terra-cerulean)]';

  return (
    <div className="relative h-dvh w-screen overflow-hidden select-none">
      {/* 100% FULL-BLEED 3D WORLD VIEWPORT */}
      <div className="fixed inset-0 z-0">
        <ViewportErrorBoundary>
          <TerrainViewport
            worldData={worldData}
            settlements={settlements}
            config={config}
            isGenerating={isGenerating}
            progress={progress}
            error={error}
            probe={probe}
            sculpt={sculpt}
            sculptOverrides={sculptOverridesRef.current}
            sculptRevision={sculptRevision}
            hasEdits={hasEdits}
            undoCount={undoCount}
            turntable={turntable}
            showcaseMode={showcaseMode}
            onChangeViewMode={handleViewMode}
            onChangeBackdrop={handleBackdropChange}
            onChangeSculpt={setSculpt}
            onToggleTurntable={handleToggleTurntable}
            onTurntableInterrupt={() => setTurntable(false)}
            onToggleShowcase={handleToggleShowcase}
            onUndoSculpt={handleSculptUndo}
            onClearSculpt={() => {
              clearAllSculptEdits(true);
              recomputeSculptedMetadata();
            }}
            onProbe={setProbe}
            onCancelGeneration={cancel}
            onCanvasReady={setViewportCanvas}
            onSculptStrokeStart={handleSculptStrokeStart}
            onSculptStrokeStep={handleSculptStrokeStep}
            onSculptStrokeEnd={recomputeSculptedMetadata}
          />
        </ViewportErrorBoundary>
      </div>

      {/* FLOATING EDITORIAL HEADER (Frosted glass capsules + feather mist scrim for 100% contrast) */}
      {!showcaseMode && (
      <header
        className={`pointer-events-none fixed inset-x-0 top-0 z-30 bg-gradient-to-b ${topScrim} to-transparent px-4 pt-3.5 pb-6 md:px-10 md:pt-5 md:pb-8`}
      >
        <div className="flex items-center justify-between gap-2.5 md:gap-3">
          {/* Top-left: TERRA wordmark + editable italic serif title in subtle glass pill */}
          <div
            className={`pointer-events-auto flex items-center gap-3 rounded-full border px-4 py-1.5 sm:gap-3.5 sm:px-5 sm:py-2 ${glassPill}`}
          >
            <Link
              href="/"
              className={`font-editorial text-lg tracking-[0.32em] uppercase transition-opacity hover:opacity-70 ${inkPrimary}`}
            >
              Terra
            </Link>
            <span
              className={`hidden h-4 w-px sm:inline-block ${
                isLight ? 'bg-[var(--terra-java)]/20' : 'bg-[var(--terra-cream)]/22'
              }`}
            />
            <div className="hidden items-baseline gap-2.5 sm:flex">
              <input
                type="text"
                value={worldName}
                onChange={(e) => {
                  setWorldName(e.target.value);
                  setSaveState('unsaved');
                }}
                aria-label="World name"
                className={`font-editorial w-36 bg-transparent text-base leading-none italic focus:outline-none ${inkPrimary}`}
              />
              <span
                className={`hidden font-telemetry text-[9px] tracking-[0.16em] uppercase xl:inline ${
                  isLight ? 'text-[var(--terra-java)]/58' : 'text-[var(--terra-cream)]/58'
                }`}
              >
                {config.general.seed}
              </span>
            </div>
          </div>

          {/* Top-center: Airy Montfort-style horizontal category nav inside frosted glass pill */}
          <nav
            aria-label="Atelier parameter sections"
            className={`pointer-events-auto hidden items-center gap-5 rounded-full border px-6 py-2 lg:flex ${glassPill}`}
          >
            {STUDIO_TABS.map((tab) => {
              const active = openTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setOpenTab((cur) => (cur === tab.id ? null : tab.id))}
                  className={`relative cursor-pointer pb-1 text-[10px] font-medium tracking-[0.2em] uppercase transition-colors ${
                    active ? inkPrimary : inkMuted
                  }`}
                >
                  {tab.label}
                  {active && (
                    <span className={`absolute inset-x-0 bottom-0 h-[1.5px] ${activeBar}`} />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Top-right: Frosted action pill + Sceptre Red Save & Monograph button */}
          <div
            className={`pointer-events-auto flex items-center gap-3 rounded-full border px-3.5 py-1.5 md:gap-4 ${glassPill}`}
          >
            <button
              type="button"
              onClick={() => {
                setOpenTab((cur) => {
                  const next = cur ? null : 'landmass';
                  if (next) setMonographOpen(false);
                  return next;
                });
              }}
              className={`cursor-pointer px-1 text-[10px] font-medium tracking-[0.18em] uppercase lg:hidden ${inkPrimary}`}
            >
              {openTab ? 'Close' : 'Atelier'}
            </button>

            <button
              type="button"
              onClick={cycleSeed}
              className={`hidden cursor-pointer text-[10px] font-medium tracking-[0.18em] uppercase transition-colors sm:inline ${inkMuted}`}
            >
              Seed
            </button>

            <button
              type="button"
              onClick={() =>
                setSculpt((prev) => {
                  const nextEnabled = !prev.enabled;
                  if (nextEnabled) setTurntable(false);
                  return { ...prev, enabled: nextEnabled };
                })
              }
              className={`cursor-pointer rounded-full px-3 py-1 text-[10px] font-medium tracking-[0.16em] uppercase transition-all ${
                sculpt.enabled
                  ? 'bg-[var(--terra-sceptre)] text-[var(--terra-cream)]'
                  : isLight
                    ? 'border border-[var(--terra-java)]/22 text-[var(--terra-java)] hover:border-[var(--terra-sceptre)]'
                    : 'border border-[var(--terra-cream)]/24 text-[var(--terra-cream)] hover:border-[var(--terra-cerulean)]'
              }`}
            >
              {sculpt.enabled ? 'Sculpting' : 'Sculpt'}
            </button>

            <button
              type="button"
              onClick={() => setProjectsOpen(true)}
              className={`hidden cursor-pointer text-[10px] font-medium tracking-[0.18em] uppercase transition-colors md:inline ${inkMuted}`}
            >
              Archive
            </button>

            <button
              type="button"
              onClick={() => setExportOpen(true)}
              className={`hidden cursor-pointer text-[10px] font-medium tracking-[0.18em] uppercase transition-colors md:inline ${inkMuted}`}
            >
              Export
            </button>

            <button
              type="button"
              onClick={() => void handleSaveWorld()}
              disabled={!metadata || saveState === 'saving'}
              className="relative inline-flex cursor-pointer items-center gap-2 rounded-full bg-[var(--terra-sceptre)] px-3.5 py-1 text-[10px] font-medium tracking-[0.18em] text-[var(--terra-cream)] uppercase transition-opacity hover:opacity-90 disabled:opacity-45"
            >
              {saveState === 'saving' ? 'Saving' : 'Save'}
              {saveState === 'unsaved' && (
                <span className="h-1.5 w-1.5 rounded-full bg-[var(--terra-cream)]" />
              )}
            </button>

            <button
              type="button"
              onClick={() =>
                setMonographOpen((v) => {
                  const next = !v;
                  if (next && typeof window !== 'undefined' && window.innerWidth < 768) {
                    setOpenTab(null);
                  }
                  return next;
                })
              }
              aria-label="Toggle world monograph"
              title="World Monograph"
              className={`flex h-6 w-6 cursor-pointer items-center justify-center rounded-full border font-editorial text-xs italic transition-colors ${
                monographOpen
                  ? 'border-[var(--terra-sceptre)] bg-[var(--terra-sceptre)] text-[var(--terra-cream)]'
                  : isLight
                    ? 'border-[var(--terra-java)]/28 text-[var(--terra-java)] hover:border-[var(--terra-java)]'
                    : 'border-[var(--terra-cream)]/28 text-[var(--terra-cream)] hover:border-[var(--terra-cream)]'
              }`}
            >
              i
            </button>
          </div>
        </div>
      </header>
      )}

      {/* FLOATING LEFT ATELIER DRAWER (glides open only when a tab is chosen) */}
      {!showcaseMode && openTab && activeTabMeta && (
        <aside
          className={`fixed top-16 bottom-20 left-4 z-20 flex w-[min(22rem,calc(100vw-2rem))] flex-col border shadow-[0_28px_80px_rgba(35,24,21,0.18)] backdrop-blur-xl transition-all duration-300 md:top-20 md:bottom-16 md:left-10 ${panelSurface}`}
        >
          {/* Drawer Header with Cartier-inspired Close × */}
          <div className={`flex items-baseline justify-between border-b px-6 py-5 ${hairline}`}>
            <div>
              <span
                className={`block text-[9px] tracking-[0.26em] uppercase ${
                  isLight ? 'text-[var(--terra-sceptre)]' : 'text-[var(--terra-cerulean)]'
                }`}
              >
                Atelier · {activeTabMeta.label}
              </span>
              <h2 className="font-editorial mt-1 text-2xl font-light">{activeTabMeta.title}</h2>
            </div>

            <button
              type="button"
              onClick={() => setOpenTab(null)}
              aria-label="Close atelier panel"
              className="flex cursor-pointer items-center gap-2 text-[9px] tracking-[0.22em] uppercase opacity-65 transition-opacity hover:opacity-100"
            >
              Close
              <span
                className={`flex h-5 w-5 items-center justify-center rounded-full border text-[11px] ${
                  isLight ? 'border-[var(--terra-java)]/25' : 'border-[var(--terra-cream)]/25'
                }`}
              >
                ×
              </span>
            </button>
          </div>

          {/* Mobile section switcher inside drawer */}
          <div className={`flex flex-wrap gap-2 border-b px-6 py-3 lg:hidden ${hairline}`}>
            {STUDIO_TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setOpenTab(t.id)}
                className={`cursor-pointer text-[9px] tracking-[0.18em] uppercase ${
                  openTab === t.id ? 'text-[var(--terra-sceptre)] underline' : 'opacity-55'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {/* Manual Regenerate callout when Auto is off or 1024^2 */}
          {needsRegeneration && (
            <div
              className={`flex items-center justify-between border-b px-6 py-2.5 ${hairline}`}
            >
              <span className="font-editorial text-sm italic opacity-80">Changes pending</span>
              <button
                type="button"
                onClick={triggerManualGenerate}
                className="cursor-pointer rounded-full bg-[var(--terra-sceptre)] px-3.5 py-1 text-[9px] tracking-[0.2em] text-[var(--terra-cream)] uppercase"
              >
                Regenerate
              </button>
            </div>
          )}

          {/* Panel Content */}
          <div className="flex-1 space-y-6 overflow-y-auto px-6 py-6">
            {openTab === 'world' && (
              <>
                <div>
                  <div className="flex items-baseline justify-between">
                    <label
                      htmlFor="atelier-seed"
                      className="text-[10px] tracking-[0.2em] uppercase opacity-60"
                    >
                      Seed Signature
                    </label>
                    <span className="font-telemetry text-[10px] opacity-55">{seedHashHex}</span>
                  </div>
                  <div className={`mt-2 flex items-center gap-2 border-b pb-1.5 ${hairline}`}>
                    <input
                      id="atelier-seed"
                      type="text"
                      value={config.general.seed}
                      onChange={(e) =>
                        updateConfig((prev) => ({
                          ...prev,
                          general: { ...prev.general, seed: e.target.value || 'TERRA-0' },
                        }))
                      }
                      className="font-telemetry w-full bg-transparent text-xs focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={cycleSeed}
                      className="shrink-0 cursor-pointer text-[9px] tracking-[0.2em] uppercase opacity-65 hover:text-[var(--terra-sceptre)] hover:opacity-100"
                    >
                      Roll
                    </button>
                  </div>
                </div>

                <AtelierOptionList
                  label="Grid Resolution"
                  columns={4}
                  light={isLight}
                  options={RESOLUTIONS}
                  value={`${config.general.resolution}`}
                  onChange={(v) =>
                    updateConfig((prev) => ({
                      ...prev,
                      general: {
                        ...prev.general,
                        resolution: Number(v) as HeightmapResolution,
                      },
                    }))
                  }
                />

                <AtelierSlider
                  label="World Span"
                  value={config.general.worldSize}
                  min={1024}
                  max={16384}
                  step={512}
                  display={`${(config.general.worldSize / 1000).toFixed(1)} km`}
                  light={isLight}
                  onChange={(val) =>
                    updateConfig((prev) => ({
                      ...prev,
                      general: { ...prev.general, worldSize: Math.round(val) },
                    }))
                  }
                />

                <AtelierToggle
                  label="Live Regeneration"
                  caption="Automatically rebuild on parameter changes (manual at 1024²)."
                  checked={autoRegenerate}
                  light={isLight}
                  onChange={setAutoRegenerate}
                />

                {/* Editorial Curated Presets */}
                <div className={`border-t pt-5 ${hairline}`}>
                  <span className="block text-[10px] tracking-[0.2em] uppercase opacity-55">
                    Curated Studies
                  </span>
                  <ul className={`mt-3 divide-y ${isLight ? 'divide-[var(--terra-java)]/10' : 'divide-[var(--terra-cream)]/10'}`}>
                    {WORLD_PRESETS.map((preset) => (
                      <li key={preset.id}>
                        <button
                          type="button"
                          onClick={() => applyPreset(preset.id)}
                          className="group flex w-full cursor-pointer items-baseline justify-between py-2 text-left transition-colors"
                        >
                          <span className="font-editorial text-lg font-light group-hover:text-[var(--terra-sceptre)] group-hover:italic">
                            {preset.name}
                          </span>
                          <span className="font-telemetry text-[9px] uppercase opacity-45">
                            {preset.config.general.seed}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Quick mobile archive/export actions */}
                <div className={`flex gap-3 border-t pt-4 md:hidden ${hairline}`}>
                  <button
                    type="button"
                    onClick={() => setProjectsOpen(true)}
                    className="flex-1 cursor-pointer rounded-full border border-current/20 py-2 text-[10px] tracking-[0.18em] uppercase"
                  >
                    Archive
                  </button>
                  <button
                    type="button"
                    onClick={() => setExportOpen(true)}
                    className="flex-1 cursor-pointer rounded-full border border-current/20 py-2 text-[10px] tracking-[0.18em] uppercase"
                  >
                    Export
                  </button>
                </div>
              </>
            )}

            {openTab === 'landmass' && (
              <>
                <AtelierOptionList
                  label="Landform Character"
                  columns={2}
                  light={isLight}
                  options={LANDFORM_OPTIONS}
                  value={config.landmass.landform}
                  onChange={(landform) =>
                    updateConfig((prev) => ({
                      ...prev,
                      landmass: { ...prev.landmass, landform },
                    }))
                  }
                />

                <AtelierSlider
                  label="Island Count"
                  value={config.landmass.islandCount}
                  min={1}
                  max={7}
                  step={1}
                  display={String(config.landmass.islandCount)}
                  light={isLight}
                  onChange={(val) =>
                    updateConfig((prev) => ({
                      ...prev,
                      landmass: { ...prev.landmass, islandCount: Math.round(val) },
                    }))
                  }
                />

                <AtelierSlider
                  label="Landmass Scale"
                  value={config.landmass.landmassScale}
                  min={0.55}
                  max={1.35}
                  step={0.05}
                  display={`${config.landmass.landmassScale.toFixed(2)}×`}
                  light={isLight}
                  onChange={(val) =>
                    updateConfig((prev) => ({
                      ...prev,
                      landmass: { ...prev.landmass, landmassScale: val },
                    }))
                  }
                />

                <AtelierSlider
                  label="Continentalness"
                  value={config.landmass.continentalness}
                  min={0.15}
                  max={0.9}
                  step={0.02}
                  display={`${Math.round(config.landmass.continentalness * 100)}%`}
                  light={isLight}
                  onChange={(val) =>
                    updateConfig((prev) => ({
                      ...prev,
                      landmass: { ...prev.landmass, continentalness: val },
                    }))
                  }
                />

                <AtelierSlider
                  label="Coastline Complexity"
                  value={config.landmass.coastlineComplexity}
                  min={0.1}
                  max={1.0}
                  step={0.02}
                  display={`${Math.round(config.landmass.coastlineComplexity * 100)}%`}
                  light={isLight}
                  onChange={(val) =>
                    updateConfig((prev) => ({
                      ...prev,
                      landmass: { ...prev.landmass, coastlineComplexity: val },
                    }))
                  }
                />

                <AtelierSlider
                  label="Edge Falloff"
                  value={config.landmass.edgeFalloff}
                  min={0.2}
                  max={1.0}
                  step={0.02}
                  display={`${Math.round(config.landmass.edgeFalloff * 100)}%`}
                  light={isLight}
                  onChange={(val) =>
                    updateConfig((prev) => ({
                      ...prev,
                      landmass: { ...prev.landmass, edgeFalloff: val },
                    }))
                  }
                />
              </>
            )}

            {openTab === 'terrain' && (
              <>
                <AtelierSlider
                  label="Elevation Scale"
                  value={config.terrain.elevationScale}
                  min={400}
                  max={3600}
                  step={50}
                  display={`${config.terrain.elevationScale} m`}
                  light={isLight}
                  onChange={(val) =>
                    updateConfig((prev) => ({
                      ...prev,
                      terrain: { ...prev.terrain, elevationScale: Math.round(val) },
                    }))
                  }
                />

                <AtelierSlider
                  label="Mountain Intensity"
                  value={config.terrain.mountainIntensity}
                  min={0}
                  max={1.0}
                  step={0.02}
                  display={`${Math.round(config.terrain.mountainIntensity * 100)}%`}
                  light={isLight}
                  onChange={(val) =>
                    updateConfig((prev) => ({
                      ...prev,
                      terrain: { ...prev.terrain, mountainIntensity: val },
                    }))
                  }
                />

                <AtelierSlider
                  label="Valley Carving"
                  value={config.terrain.valleyIntensity}
                  min={0}
                  max={1.0}
                  step={0.02}
                  display={`${Math.round(config.terrain.valleyIntensity * 100)}%`}
                  light={isLight}
                  onChange={(val) =>
                    updateConfig((prev) => ({
                      ...prev,
                      terrain: { ...prev.terrain, valleyIntensity: val },
                    }))
                  }
                />

                <AtelierSlider
                  label="Roughness"
                  value={config.terrain.roughness}
                  min={0.1}
                  max={0.95}
                  step={0.02}
                  display={`${Math.round(config.terrain.roughness * 100)}%`}
                  light={isLight}
                  onChange={(val) =>
                    updateConfig((prev) => ({
                      ...prev,
                      terrain: { ...prev.terrain, roughness: val },
                    }))
                  }
                />

                <AtelierSlider
                  label="Noise Frequency"
                  value={config.terrain.noiseFrequency}
                  min={0.8}
                  max={5.5}
                  step={0.1}
                  display={`${config.terrain.noiseFrequency.toFixed(1)}×`}
                  light={isLight}
                  onChange={(val) =>
                    updateConfig((prev) => ({
                      ...prev,
                      terrain: { ...prev.terrain, noiseFrequency: val },
                    }))
                  }
                />

                <AtelierSlider
                  label="Octaves"
                  value={config.terrain.noiseOctaves}
                  min={2}
                  max={8}
                  step={1}
                  display={String(config.terrain.noiseOctaves)}
                  light={isLight}
                  onChange={(val) =>
                    updateConfig((prev) => ({
                      ...prev,
                      terrain: { ...prev.terrain, noiseOctaves: Math.round(val) },
                    }))
                  }
                />

                <div className={`space-y-4 border-t pt-5 ${hairline}`}>
                  <AtelierToggle
                    label="Hydraulic Erosion"
                    caption="Carves natural drainage gullies and scree aprons."
                    checked={config.terrain.erosion.enabled}
                    light={isLight}
                    onChange={(enabled) =>
                      updateConfig((prev) => ({
                        ...prev,
                        terrain: {
                          ...prev.terrain,
                          erosion: { ...prev.terrain.erosion, enabled },
                        },
                      }))
                    }
                  />

                  {config.terrain.erosion.enabled && (
                    <>
                      <AtelierSlider
                        label="Rain Droplets"
                        value={config.terrain.erosion.iterations}
                        min={4000}
                        max={48000}
                        step={2000}
                        display={`${Math.round(config.terrain.erosion.iterations / 1000)}k`}
                        light={isLight}
                        onChange={(val) =>
                          updateConfig((prev) => ({
                            ...prev,
                            terrain: {
                              ...prev.terrain,
                              erosion: { ...prev.terrain.erosion, iterations: Math.round(val) },
                            },
                          }))
                        }
                      />
                      <AtelierSlider
                        label="Erosion Strength"
                        value={config.terrain.erosion.erosionStrength}
                        min={0.08}
                        max={0.65}
                        step={0.02}
                        display={`${Math.round(config.terrain.erosion.erosionStrength * 100)}%`}
                        light={isLight}
                        onChange={(val) =>
                          updateConfig((prev) => ({
                            ...prev,
                            terrain: {
                              ...prev.terrain,
                              erosion: { ...prev.terrain.erosion, erosionStrength: val },
                            },
                          }))
                        }
                      />
                    </>
                  )}
                </div>

                {/* Brush size & strength fine-tuning when sculpting */}
                {sculpt.enabled && (
                  <div className={`space-y-4 border-t pt-5 ${hairline}`}>
                    <span className="block text-[10px] tracking-[0.2em] uppercase opacity-55">
                      Sculpt Brush Calibration
                    </span>
                    <AtelierSlider
                      label="Brush Radius"
                      value={sculpt.radius}
                      min={0.03}
                      max={0.2}
                      step={0.01}
                      display={`${Math.round(sculpt.radius * 100)}%`}
                      light={isLight}
                      onChange={(val) => setSculpt((prev) => ({ ...prev, radius: val }))}
                    />
                    <AtelierSlider
                      label="Brush Strength"
                      value={sculpt.strength}
                      min={0.1}
                      max={1.0}
                      step={0.05}
                      display={`${Math.round(sculpt.strength * 100)}%`}
                      light={isLight}
                      onChange={(val) => setSculpt((prev) => ({ ...prev, strength: val }))}
                    />
                  </div>
                )}
              </>
            )}

            {openTab === 'climate' && (
              <>
                <AtelierSlider
                  label="Temperature Base"
                  value={config.climate.temperatureBaseline}
                  min={0.05}
                  max={0.95}
                  step={0.02}
                  display={`${Math.round(config.climate.temperatureBaseline * 45 - 10)}°C`}
                  light={isLight}
                  onChange={(val) =>
                    updateConfig((prev) => ({
                      ...prev,
                      climate: { ...prev.climate, temperatureBaseline: val },
                    }))
                  }
                />

                <AtelierSlider
                  label="Thermal Variation"
                  value={config.climate.temperatureVariation}
                  min={0.05}
                  max={0.9}
                  step={0.02}
                  display={`${Math.round(config.climate.temperatureVariation * 100)}%`}
                  light={isLight}
                  onChange={(val) =>
                    updateConfig((prev) => ({
                      ...prev,
                      climate: { ...prev.climate, temperatureVariation: val },
                    }))
                  }
                />

                <AtelierSlider
                  label="Moisture"
                  value={config.climate.moisture}
                  min={0.05}
                  max={0.95}
                  step={0.02}
                  display={`${Math.round(config.climate.moisture * 100)}%`}
                  light={isLight}
                  onChange={(val) =>
                    updateConfig((prev) => ({
                      ...prev,
                      climate: { ...prev.climate, moisture: val },
                    }))
                  }
                />

                <AtelierSlider
                  label="Rainfall"
                  value={config.climate.rainfall}
                  min={0.05}
                  max={0.95}
                  step={0.02}
                  display={`${Math.round(config.climate.rainfall * 100)}%`}
                  light={isLight}
                  onChange={(val) =>
                    updateConfig((prev) => ({
                      ...prev,
                      climate: { ...prev.climate, rainfall: val },
                    }))
                  }
                />

                <AtelierSlider
                  label="Climate Intensity"
                  value={config.climate.climateIntensity}
                  min={0.15}
                  max={1.2}
                  step={0.05}
                  display={`${Math.round(config.climate.climateIntensity * 100)}%`}
                  light={isLight}
                  onChange={(val) =>
                    updateConfig((prev) => ({
                      ...prev,
                      climate: { ...prev.climate, climateIntensity: val },
                    }))
                  }
                />
              </>
            )}

            {openTab === 'water' && (
              <>
                <AtelierSlider
                  label="Sea Level"
                  value={config.water.seaLevel}
                  min={0.08}
                  max={0.78}
                  step={0.01}
                  display={`${Math.round(config.water.seaLevel * 100)}%`}
                  light={isLight}
                  onChange={(val) =>
                    updateConfig((prev) => ({
                      ...prev,
                      water: { ...prev.water, seaLevel: val },
                    }))
                  }
                />

                <AtelierSlider
                  label="River Network Density"
                  value={config.water.riverIntensity}
                  min={0}
                  max={1.0}
                  step={0.05}
                  display={`${Math.round(config.water.riverIntensity * 100)}%`}
                  light={isLight}
                  onChange={(val) =>
                    updateConfig((prev) => ({
                      ...prev,
                      water: { ...prev.water, riverIntensity: val },
                    }))
                  }
                />

                <AtelierSlider
                  label="Inland Lake Frequency"
                  value={config.water.lakeFrequency}
                  min={0}
                  max={1.0}
                  step={0.05}
                  display={`${Math.round(config.water.lakeFrequency * 100)}%`}
                  light={isLight}
                  onChange={(val) =>
                    updateConfig((prev) => ({
                      ...prev,
                      water: { ...prev.water, lakeFrequency: val },
                    }))
                  }
                />

                <AtelierOptionList
                  label="Water Surface (Live)"
                  columns={3}
                  light={isLight}
                  options={
                    [
                      { id: 'deep-ocean', label: 'Deep' },
                      { id: 'coastal-clear', label: 'Coastal' },
                      { id: 'dark-slate', label: 'Slate' },
                    ] as readonly { id: WaterAppearance; label: string }[]
                  }
                  value={config.rendering.waterAppearance}
                  onChange={(waterAppearance) =>
                    updateConfig((prev) => ({
                      ...prev,
                      rendering: { ...prev.rendering, waterAppearance },
                    }))
                  }
                />
              </>
            )}

            {openTab === 'scene' && (
              <>
                <AtelierOptionList
                  label="Studio Atmosphere (Live)"
                  columns={3}
                  light={isLight}
                  options={
                    [
                      { id: 'cerulean', label: 'Cerulean' },
                      { id: 'parchment', label: 'Parchment' },
                      { id: 'nocturne', label: 'Nocturne' },
                    ] as readonly { id: StudioBackdrop; label: string }[]
                  }
                  value={backdrop}
                  onChange={handleBackdropChange}
                />

                <AtelierOptionList
                  label="Weather (Live)"
                  columns={3}
                  light={isLight}
                  options={
                    [
                      { id: 'clear', label: 'Clear' },
                      { id: 'rain', label: 'Rain' },
                      { id: 'snow', label: 'Snow' },
                    ] as readonly { id: WeatherMode; label: string }[]
                  }
                  value={config.rendering.weatherMode ?? 'clear'}
                  onChange={(weatherMode) =>
                    updateConfig((prev) => ({
                      ...prev,
                      rendering: { ...prev.rendering, weatherMode },
                    }))
                  }
                />

                <AtelierSlider
                  label="Mist & Fog Density (Live)"
                  value={config.rendering.fogDensity ?? 0.42}
                  min={0}
                  max={1}
                  step={0.02}
                  display={`${Math.round((config.rendering.fogDensity ?? 0.42) * 100)}%`}
                  light={isLight}
                  onChange={(fogDensity) =>
                    updateConfig((prev) => ({
                      ...prev,
                      rendering: { ...prev.rendering, fogDensity },
                    }))
                  }
                />

                <AtelierOptionList
                  label="Terrain Finish (Live)"
                  columns={3}
                  light={isLight}
                  options={
                    [
                      { id: 'natural', label: 'Natural' },
                      { id: 'mineral', label: 'Mineral' },
                      { id: 'cartographic', label: 'Print' },
                    ] as readonly { id: TerrainMaterialStyle; label: string }[]
                  }
                  value={config.rendering.terrainMaterialStyle}
                  onChange={(terrainMaterialStyle) =>
                    updateConfig((prev) => ({
                      ...prev,
                      rendering: { ...prev.rendering, terrainMaterialStyle },
                    }))
                  }
                />

                <AtelierSlider
                  label="Sun Azimuth (Live)"
                  value={config.rendering.lighting.sunAzimuth}
                  min={0}
                  max={360}
                  step={2}
                  display={`${Math.round(config.rendering.lighting.sunAzimuth)}°`}
                  light={isLight}
                  onChange={(val) =>
                    updateConfig((prev) => ({
                      ...prev,
                      rendering: {
                        ...prev.rendering,
                        lighting: { ...prev.rendering.lighting, sunAzimuth: val },
                      },
                    }))
                  }
                />

                <AtelierSlider
                  label="Sun Elevation (Live)"
                  value={config.rendering.lighting.sunElevation}
                  min={8}
                  max={80}
                  step={1}
                  display={`${Math.round(config.rendering.lighting.sunElevation)}°`}
                  light={isLight}
                  onChange={(val) =>
                    updateConfig((prev) => ({
                      ...prev,
                      rendering: {
                        ...prev.rendering,
                        lighting: { ...prev.rendering.lighting, sunElevation: val },
                      },
                    }))
                  }
                />

                <div className={`space-y-4 border-t pt-4 ${hairline}`}>
                  <AtelierToggle
                    label="Procedural Forests"
                    caption="GPU-instanced wooded canopy on forested slopes."
                    checked={config.rendering.vegetationEnabled}
                    light={isLight}
                    onChange={(vegetationEnabled) =>
                      updateConfig((prev) => ({
                        ...prev,
                        rendering: { ...prev.rendering, vegetationEnabled },
                      }))
                    }
                  />
                  <AtelierToggle
                    label="Settlements & Landmarks"
                    caption="Harbors, river-valley villages, and ridge watchtowers."
                    checked={config.rendering.settlementsEnabled ?? true}
                    light={isLight}
                    onChange={(settlementsEnabled) =>
                      updateConfig((prev) => ({
                        ...prev,
                        rendering: { ...prev.rendering, settlementsEnabled },
                      }))
                    }
                  />
                  <AtelierToggle
                    label="Atmospheric Clouds"
                    caption="High-altitude drifting translucent cloud clusters."
                    checked={config.rendering.cloudsEnabled}
                    light={isLight}
                    onChange={(cloudsEnabled) =>
                      updateConfig((prev) => ({
                        ...prev,
                        rendering: { ...prev.rendering, cloudsEnabled },
                      }))
                    }
                  />
                  <AtelierToggle
                    label="Cinematic Turntable"
                    caption="Slow orbital showcase rotation (press T to toggle)."
                    checked={turntable}
                    light={isLight}
                    onChange={(next) => {
                      if (next) {
                        setSculpt((s) => (s.enabled ? { ...s, enabled: false } : s));
                      }
                      setTurntable(next);
                    }}
                  />
                </div>

                <AtelierOptionList
                  label="Shadow & Detail Quality"
                  columns={3}
                  light={isLight}
                  options={
                    [
                      { id: 'low', label: 'Low' },
                      { id: 'medium', label: 'Medium' },
                      { id: 'high', label: 'High' },
                    ] as readonly { id: VisualQuality; label: string }[]
                  }
                  value={config.rendering.visualQuality}
                  onChange={(visualQuality) =>
                    updateConfig((prev) => ({
                      ...prev,
                      rendering: { ...prev.rendering, visualQuality },
                    }))
                  }
                />
              </>
            )}
          </div>
        </aside>
      )}

      {/* FLOATING RIGHT WORLD MONOGRAPH (Exhibition Placard Inspector) */}
      {!showcaseMode && monographOpen && (
        <aside
          className={`fixed top-16 right-4 z-20 max-h-[calc(100dvh-9.5rem)] w-[min(18rem,calc(100vw-2rem))] overflow-y-auto border p-5 shadow-[0_28px_80px_rgba(35,24,21,0.16)] backdrop-blur-xl md:top-20 md:right-10 md:w-72 md:p-6 ${panelSurface}`}
        >
          <div className={`flex items-baseline justify-between border-b pb-4 ${hairline}`}>
            <div>
              <span
                className={`block text-[9px] tracking-[0.26em] uppercase ${
                  isLight ? 'text-[var(--terra-sceptre)]' : 'text-[var(--terra-cerulean)]'
                }`}
              >
                Monograph
              </span>
              <h3 className="font-editorial mt-1 text-2xl font-light italic">{worldName}</h3>
            </div>
            <button
              type="button"
              onClick={() => setMonographOpen(false)}
              className="cursor-pointer text-[10px] opacity-55 hover:opacity-100"
              aria-label="Close world monograph"
            >
              ×
            </button>
          </div>

          <dl className="mt-4 space-y-2.5 text-xs">
            <MonographRow
              label="Geography"
              value={metadata ? LANDFORM_LABELS[metadata.resolvedLandform] : '—'}
            />
            <MonographRow label="Seed" value={config.general.seed} />
            <MonographRow
              label="Resolution"
              value={`${config.general.resolution} × ${config.general.resolution}`}
            />
            <MonographRow
              label="Summit"
              value={metadata ? `+${metadata.maximumElevation} m` : '—'}
            />
            <MonographRow
              label="Land / Sea"
              value={
                metadata
                  ? `${Math.round(metadata.landCoverage * 100)}% / ${Math.round(
                      metadata.waterCoverage * 100
                    )}%`
                  : '—'
              }
            />
            <MonographRow
              label="Synthesis"
              value={metadata ? `${metadata.generationTimeMs.toFixed(0)} ms` : '—'}
            />
          </dl>

          {settlements.length > 0 && (
            <div className={`mt-5 border-t pt-4 ${hairline}`}>
              <span className="block text-[9px] tracking-[0.24em] uppercase opacity-55">
                Settlements &amp; Landmarks
              </span>
              <ul className="mt-3 space-y-2">
                {settlements.map((site) => {
                  const elevM = Math.round(
                    (site.elevation - config.water.seaLevel) * config.terrain.elevationScale
                  );
                  return (
                    <li key={site.id} className="flex items-baseline justify-between gap-2 text-[11px]">
                      <span className="truncate font-editorial text-sm italic opacity-90">
                        {site.name}
                      </span>
                      <span className="shrink-0 font-telemetry text-[9px] uppercase opacity-55">
                        {SETTLEMENT_KIND_LABELS[site.kind]} · +{Math.max(0, elevM)}m
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {topBiomes.length > 0 && (
            <div className={`mt-5 border-t pt-4 ${hairline}`}>
              <span className="block text-[9px] tracking-[0.24em] uppercase opacity-55">
                Biome Composition
              </span>
              <div className="mt-3 space-y-2">
                {topBiomes.map(([name, ratio]) => (
                  <div key={name}>
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="flex items-center gap-2 opacity-80">
                        <span
                          className="inline-block h-1.5 w-1.5 rounded-full"
                          style={{ backgroundColor: BIOME_HEX_BY_NAME[name] ?? '#A5BCD6' }}
                        />
                        {name}
                      </span>
                      <span className="font-telemetry text-[10px] opacity-65">
                        {(ratio * 100).toFixed(1)}%
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </aside>
      )}

      {/* WHISPER TOAST NOTIFICATION */}
      {notice && (
        <div className="pointer-events-none fixed top-20 left-1/2 z-40 -translate-x-1/2 rounded-full bg-[var(--terra-java)]/92 px-5 py-2 text-[11px] tracking-[0.14em] text-[var(--terra-cream)] shadow-xl backdrop-blur-md">
          {notice}
        </div>
      )}

      {/* ARCHIVE & EXPORT MODALS */}
      <ProjectsDrawer
        open={projectsOpen}
        activeWorldId={activeWorldId}
        onClose={() => setProjectsOpen(false)}
        onOpenWorld={(id) => void handleOpenSavedWorld(id)}
        onNewWorld={handleNewWorld}
        onNotice={showNotice}
      />

      <ExportDialog
        open={exportOpen}
        worldName={worldName}
        config={config}
        worldData={worldData}
        viewportCanvas={viewportCanvas}
        onClose={() => setExportOpen(false)}
        onImportConfig={handleImportConfig}
        onNotice={showNotice}
      />
    </div>
  );
}

const SETTLEMENT_KIND_LABELS: Record<SettlementKind, string> = {
  harbor: 'Harbor',
  village: 'Village',
  watchtower: 'Watch',
};

function MonographRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-[10px] tracking-[0.16em] uppercase opacity-55">{label}</dt>
      <dd className="font-telemetry text-[11px]">{value}</dd>
    </div>
  );
}
