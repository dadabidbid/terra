'use client';

import { useState } from 'react';
import { Canvas } from '@react-three/fiber';
import type { SculptOverrides, SculptTool, SettlementSite } from '@terra/core';
import { CAMERA_PRESETS, type CameraPresetId } from '@terra/renderer';
import type {
  GeneratedWorldData,
  StudioBackdrop,
  ViewMode,
  WorldConfig,
} from '@terra/world-config';
import type { GenerationProgressState } from '@/hooks/useWorldGenerator';
import { TerrainScene, type SculptSettings, type ViewportProbe } from './TerrainScene';

interface TerrainViewportProps {
  worldData: GeneratedWorldData | null;
  settlements?: readonly SettlementSite[];
  config: WorldConfig;
  isGenerating: boolean;
  progress: GenerationProgressState | null;
  error: string | null;
  probe: ViewportProbe | null;
  sculpt?: SculptSettings;
  sculptOverrides?: SculptOverrides | null;
  sculptRevision?: number;
  hasEdits?: boolean;
  undoCount?: number;
  turntable?: boolean;
  showcaseMode?: boolean;
  onChangeViewMode: (mode: ViewMode) => void;
  onChangeBackdrop: (backdrop: StudioBackdrop) => void;
  onChangeSculpt?: (updater: (prev: SculptSettings) => SculptSettings) => void;
  onToggleTurntable?: () => void;
  onTurntableInterrupt?: () => void;
  onToggleShowcase?: () => void;
  onUndoSculpt?: () => void;
  onClearSculpt?: () => void;
  onProbe: (probe: ViewportProbe | null) => void;
  onCancelGeneration: () => void;
  onCanvasReady?: (canvas: HTMLCanvasElement | null) => void;
  onSculptStrokeStart?: () => void;
  onSculptStrokeStep?: () => void;
  onSculptStrokeEnd?: () => void;
}

const VIEW_MODES: readonly { id: ViewMode; label: string }[] = [
  { id: 'biome', label: 'Shaded' },
  { id: 'elevation', label: 'Elevation' },
  { id: 'temperature', label: 'Temp' },
  { id: 'moisture', label: 'Moisture' },
  { id: 'wireframe', label: 'Wire' },
];

const SCULPT_TOOLS: readonly { id: SculptTool; label: string }[] = [
  { id: 'raise', label: 'Raise' },
  { id: 'lower', label: 'Lower' },
  { id: 'smooth', label: 'Smooth' },
  { id: 'flatten', label: 'Flatten' },
  { id: 'water', label: 'Water' },
  { id: 'foliage', label: 'Forest' },
  { id: 'clear-foliage', label: 'Clear' },
];

const BACKDROP_SWATCHES: readonly { id: StudioBackdrop; label: string; color: string }[] = [
  { id: 'cerulean', label: 'Cerulean Mist', color: '#A5BCD6' },
  { id: 'parchment', label: 'Parchment Atelier', color: '#F5EFC6' },
  { id: 'nocturne', label: 'Nocturne Velvet', color: '#231815' },
];

const STAGE_LABELS: Record<string, string> = {
  'seed-init': 'Seeding streams',
  landmass: 'Shaping landmass',
  terrain: 'Sculpting relief',
  processing: 'Refining terrain',
  'sea-level': 'Drawing coastlines',
  climate: 'Computing climate',
  hydrology: 'Carving rivers & lakes',
  biomes: 'Mapping biomes',
  assembly: 'Assembling world',
};

export function TerrainViewport({
  worldData,
  settlements = [],
  config,
  isGenerating,
  progress,
  error,
  probe,
  sculpt,
  sculptOverrides = null,
  sculptRevision = 0,
  hasEdits = false,
  undoCount = 0,
  turntable = false,
  showcaseMode = false,
  onChangeViewMode,
  onChangeBackdrop,
  onChangeSculpt,
  onToggleTurntable,
  onTurntableInterrupt,
  onToggleShowcase,
  onUndoSculpt,
  onClearSculpt,
  onProbe,
  onCancelGeneration,
  onCanvasReady,
  onSculptStrokeStart,
  onSculptStrokeStep,
  onSculptStrokeEnd,
}: TerrainViewportProps) {
  const [cameraCommand, setCameraCommand] = useState<{
    presetId: CameraPresetId;
    seq: number;
  } | null>(null);
  const [cameraIndex, setCameraIndex] = useState(0);
  const [contextLost, setContextLost] = useState(false);

  const backdrop = config.rendering.studioBackdrop ?? 'cerulean';
  const isLight = backdrop !== 'nocturne';

  const triggerCameraPreset = (presetId: CameraPresetId) => {
    const idx = CAMERA_PRESETS.findIndex((p) => p.id === presetId);
    if (idx >= 0) setCameraIndex(idx);
    setCameraCommand((prev) => ({ presetId, seq: (prev?.seq ?? 0) + 1 }));
  };

  const cycleMobileCamera = () => {
    const nextIdx = (cameraIndex + 1) % CAMERA_PRESETS.length;
    const preset = CAMERA_PRESETS[nextIdx];
    if (preset) triggerCameraPreset(preset.id);
  };

  const inkPrimary = isLight ? 'text-[var(--terra-java)]' : 'text-[var(--terra-cream)]';
  const inkMuted = isLight
    ? 'text-[var(--terra-java)]/75 hover:text-[var(--terra-java)]'
    : 'text-[var(--terra-cream)]/76 hover:text-[var(--terra-cream)]';
  const hairlineBg = isLight ? 'bg-[var(--terra-java)]/20' : 'bg-[var(--terra-cream)]/22';
  const activeUnderline = isLight ? 'bg-[var(--terra-sceptre)]' : 'bg-[var(--terra-cerulean)]';
  const glassPill = isLight
    ? 'border-[var(--terra-java)]/12 bg-[var(--terra-cream)]/82 shadow-[0_8px_28px_rgba(35,24,21,0.09)] backdrop-blur-xl'
    : 'border-[var(--terra-cream)]/15 bg-[var(--terra-java)]/80 shadow-[0_8px_28px_rgba(0,0,0,0.32)] backdrop-blur-xl';
  const bottomScrim =
    backdrop === 'cerulean'
      ? 'from-[#c7d6e6]/55'
      : backdrop === 'parchment'
        ? 'from-[#ede5c8]/55'
        : 'from-[#1c1311]/65';

  return (
    <div className="relative h-full w-full overflow-hidden">
      {contextLost ? (
        <div className="flex h-full flex-col items-center justify-center gap-4 bg-[var(--terra-java)] px-6 text-center text-[var(--terra-cream)]">
          <p className="font-editorial text-3xl font-light">WebGL context interrupted</p>
          <p className="max-w-sm text-xs text-[var(--terra-text-secondary)]">
            Your browser temporarily released the GPU context. Restore to resume viewing.
          </p>
          <button
            type="button"
            onClick={() => setContextLost(false)}
            className="cursor-pointer rounded-full bg-[var(--terra-cream)] px-6 py-2 text-[10px] tracking-[0.22em] text-[var(--terra-java)] uppercase"
          >
            Restore Viewport
          </button>
        </div>
      ) : (
        <Canvas
          shadows
          dpr={[1, config.rendering.visualQuality === 'high' ? 2 : 1.5]}
          camera={{ position: [9.2, 7.6, 9.6], fov: 38, near: 0.1, far: 120 }}
          gl={{ antialias: true, preserveDrawingBuffer: true }}
          onCreated={({ gl }) => {
            const dom = gl.domElement;
            onCanvasReady?.(dom);
            dom.addEventListener('webglcontextlost', (e) => {
              e.preventDefault();
              setContextLost(true);
            });
            dom.addEventListener('webglcontextrestored', () => {
              setContextLost(false);
            });
          }}
        >
          <TerrainScene
            worldData={worldData}
            config={config}
            cameraCommand={cameraCommand}
            settlements={settlements}
            turntable={turntable}
            sculpt={sculpt}
            sculptOverrides={sculptOverrides}
            sculptRevision={sculptRevision}
            onProbe={onProbe}
            onTurntableInterrupt={onTurntableInterrupt}
            onSculptStrokeStart={onSculptStrokeStart}
            onSculptStrokeStep={onSculptStrokeStep}
            onSculptStrokeEnd={onSculptStrokeEnd}
          />
        </Canvas>
      )}

      {/* GENERATION PROGRESS — WHISPER-THIN EDITORIAL INDICATOR */}
      {isGenerating && progress && (
        <div
          className={`pointer-events-auto absolute top-22 left-1/2 z-20 flex -translate-x-1/2 items-center gap-4 rounded-full border px-5 py-2 backdrop-blur-xl ${
            isLight
              ? 'border-[var(--terra-java)]/15 bg-[var(--terra-cream)]/88 text-[var(--terra-java)]'
              : 'border-[var(--terra-cream)]/18 bg-[var(--terra-java)]/85 text-[var(--terra-cream)]'
          }`}
        >
          <span className="font-editorial text-sm italic">
            {STAGE_LABELS[progress.stage] ?? progress.stage}
          </span>
          <div className={`h-px w-20 ${hairlineBg}`}>
            <div
              className={`h-full transition-all duration-150 ${activeUnderline}`}
              style={{ width: `${Math.round(progress.progress * 100)}%` }}
            />
          </div>
          <button
            type="button"
            onClick={onCancelGeneration}
            className="cursor-pointer text-[9px] tracking-[0.2em] uppercase opacity-60 hover:opacity-100"
          >
            Cancel
          </button>
        </div>
      )}

      {/* ERROR BANNER */}
      {error && (
        <div className="absolute top-22 left-1/2 z-20 max-w-sm -translate-x-1/2 rounded-full bg-[var(--terra-sceptre)] px-5 py-2 text-xs text-[var(--terra-cream)] shadow-lg">
          {error}
        </div>
      )}

      {/* FLOATING SCULPT ATELIER PILL (elevated cleanly above bottom rail when Sculpt is ON) */}
      {!showcaseMode && sculpt?.enabled && onChangeSculpt && (
        <div
          className={`pointer-events-auto absolute bottom-16 left-1/2 z-20 flex max-w-[94%] -translate-x-1/2 flex-wrap items-center justify-center gap-1 rounded-full border px-3 py-1.5 shadow-[0_20px_50px_rgba(35,24,21,0.18)] backdrop-blur-xl ${
            isLight
              ? 'border-[var(--terra-java)]/14 bg-[var(--terra-cream)]/92 text-[var(--terra-java)]'
              : 'border-[var(--terra-cream)]/16 bg-[var(--terra-java)]/88 text-[var(--terra-cream)]'
          }`}
        >
          {SCULPT_TOOLS.map((item) => {
            const active = sculpt.tool === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onChangeSculpt((prev) => ({ ...prev, tool: item.id }))}
                className={`cursor-pointer rounded-full px-3 py-1 text-[10px] tracking-[0.14em] uppercase transition-all duration-200 ${
                  active
                    ? 'bg-[var(--terra-sceptre)] text-[var(--terra-cream)]'
                    : isLight
                      ? 'text-[var(--terra-java)]/70 hover:text-[var(--terra-java)]'
                      : 'text-[var(--terra-cream)]/70 hover:text-[var(--terra-cream)]'
                }`}
              >
                {item.label}
              </button>
            );
          })}

          {(undoCount > 0 || hasEdits) && (
            <span className={`mx-1.5 h-3.5 w-px ${hairlineBg}`} />
          )}

          {undoCount > 0 && onUndoSculpt && (
            <button
              type="button"
              onClick={onUndoSculpt}
              className="cursor-pointer rounded-full px-2.5 py-1 font-telemetry text-[10px] uppercase opacity-75 hover:opacity-100"
            >
              Undo ({undoCount})
            </button>
          )}

          {hasEdits && onClearSculpt && (
            <button
              type="button"
              onClick={onClearSculpt}
              className="cursor-pointer rounded-full px-2.5 py-1 text-[10px] tracking-[0.12em] uppercase opacity-60 hover:text-[var(--terra-sceptre)] hover:opacity-100"
            >
              Clear
            </button>
          )}
        </div>
      )}

      {/* MINIMAL FLOATING EXIT PILL WHEN IN UNOBSTRUCTED SHOWCASE MODE */}
      {showcaseMode && (
        <div
          className={`pointer-events-auto fixed right-6 bottom-6 z-30 flex items-center gap-3 rounded-full border px-4 py-2 opacity-50 transition-opacity duration-300 hover:opacity-100 md:right-10 ${glassPill}`}
        >
          {onToggleTurntable && (
            <button
              type="button"
              onClick={onToggleTurntable}
              title="Toggle Cinematic Turntable (T)"
              className={`flex cursor-pointer items-center gap-2 text-[10px] font-medium tracking-[0.18em] uppercase transition-colors ${
                turntable
                  ? isLight
                    ? 'text-[var(--terra-sceptre)]'
                    : 'text-[var(--terra-cerulean)]'
                  : inkMuted
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  turntable
                    ? isLight
                      ? 'animate-pulse bg-[var(--terra-sceptre)]'
                      : 'animate-pulse bg-[var(--terra-cerulean)]'
                    : isLight
                      ? 'bg-[var(--terra-java)]/35'
                      : 'bg-[var(--terra-cream)]/35'
                }`}
              />
              {turntable ? 'Orbiting' : 'Orbit'}
            </button>
          )}
          {onToggleTurntable && onToggleShowcase && (
            <span className={`h-3 w-px ${hairlineBg}`} />
          )}
          {onToggleShowcase && (
            <button
              type="button"
              onClick={onToggleShowcase}
              title="Exit Showcase Mode (H or Esc)"
              className={`cursor-pointer text-[10px] font-medium tracking-[0.18em] uppercase transition-colors ${inkPrimary}`}
            >
              Exit Showcase
            </button>
          )}
        </div>
      )}

      {/* BOTTOM FLOATING EDITORIAL RAIL (guaranteed legible over dark ocean or bright mist) */}
      {!showcaseMode && (
        <div
          className={`pointer-events-none fixed inset-x-0 bottom-0 z-20 bg-gradient-to-t ${bottomScrim} to-transparent px-4 pt-6 pb-[max(1rem,env(safe-area-inset-bottom))] md:px-10 md:pt-8 md:pb-5`}
        >
          <div className="flex flex-wrap items-end justify-between gap-2.5 md:gap-4">
            {/* Bottom-left: Frosted Glass View Modes & Camera Angles pill */}
            <div
              className={`pointer-events-auto flex flex-wrap items-center gap-x-3.5 gap-y-1.5 rounded-full border px-3.5 py-1.5 sm:gap-x-5 sm:px-5 sm:py-2 ${glassPill}`}
            >
              <div className="flex items-center gap-2.5 sm:gap-4">
                {VIEW_MODES.map((mode) => {
                  const active = config.rendering.viewMode === mode.id;
                  return (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() => onChangeViewMode(mode.id)}
                      className={`relative cursor-pointer pb-1 text-[9px] font-medium tracking-[0.14em] uppercase transition-colors sm:text-[10px] sm:tracking-[0.18em] ${
                        active ? inkPrimary : inkMuted
                      }`}
                    >
                      {mode.label}
                      {active && (
                        <span
                          className={`absolute inset-x-0 bottom-0 h-[1.5px] ${activeUnderline}`}
                        />
                      )}
                    </button>
                  );
                })}
              </div>

              <span className={`h-3 w-px sm:h-3.5 ${hairlineBg}`} />

              {/* Mobile compact camera angle cycler */}
              <button
                type="button"
                onClick={cycleMobileCamera}
                className={`cursor-pointer pb-1 text-[9px] font-medium tracking-[0.14em] uppercase transition-colors sm:hidden ${inkMuted}`}
                title="Cycle camera angle"
              >
                {CAMERA_PRESETS[cameraIndex]?.label ?? 'Angle'}
              </button>

              <div className="hidden items-center gap-3.5 sm:flex">
                {CAMERA_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => triggerCameraPreset(preset.id)}
                    className={`cursor-pointer pb-1 text-[10px] font-medium tracking-[0.16em] uppercase transition-colors ${inkMuted}`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Bottom-right: Live Elevation Pill + Showcase Controls + Pantone Atmosphere Swatches */}
            <div className="pointer-events-auto flex items-center gap-2.5">
              {probe && (
                <span
                  className={`hidden rounded-full border px-3.5 py-1.5 font-editorial text-sm italic lg:inline ${glassPill} ${inkPrimary}`}
                >
                  {probe.elevationMeters >= 0 ? '+' : ''}
                  {probe.elevationMeters} m
                </span>
              )}

              {(onToggleTurntable || onToggleShowcase) && (
                <div
                  className={`flex items-center gap-3 rounded-full border px-3.5 py-1.5 ${glassPill}`}
                >
                  {onToggleTurntable && (
                    <button
                      type="button"
                      onClick={onToggleTurntable}
                      title="Cinematic Turntable Orbit (T)"
                      className={`flex cursor-pointer items-center gap-1.5 text-[10px] font-medium tracking-[0.16em] uppercase transition-colors ${
                        turntable
                          ? isLight
                            ? 'text-[var(--terra-sceptre)]'
                            : 'text-[var(--terra-cerulean)]'
                          : inkMuted
                      }`}
                    >
                      <span
                        className={`h-1.5 w-1.5 rounded-full transition-colors ${
                          turntable
                            ? isLight
                              ? 'animate-pulse bg-[var(--terra-sceptre)]'
                              : 'animate-pulse bg-[var(--terra-cerulean)]'
                            : isLight
                              ? 'bg-[var(--terra-java)]/30'
                              : 'bg-[var(--terra-cream)]/30'
                        }`}
                      />
                      Orbit
                    </button>
                  )}

                  {onToggleTurntable && onToggleShowcase && (
                    <span className={`h-3 w-px ${hairlineBg}`} />
                  )}

                  {onToggleShowcase && (
                    <button
                      type="button"
                      onClick={onToggleShowcase}
                      title="Unobstructed Showcase Mode (H)"
                      className={`cursor-pointer text-[10px] font-medium tracking-[0.16em] uppercase transition-colors ${inkMuted}`}
                    >
                      Showcase
                    </button>
                  )}
                </div>
              )}

              <div
                className={`flex items-center gap-2 rounded-full border px-3 py-2 ${glassPill}`}
                title="Switch Studio Atmosphere"
              >
                {BACKDROP_SWATCHES.map((sw) => {
                  const active = backdrop === sw.id;
                  return (
                    <button
                      key={sw.id}
                      type="button"
                      onClick={() => onChangeBackdrop(sw.id)}
                      aria-label={sw.label}
                      title={sw.label}
                      className={`h-3.5 w-3.5 cursor-pointer rounded-full border transition-transform duration-200 ${
                        active
                          ? 'scale-120 border-[var(--terra-sceptre)] ring-1 ring-[var(--terra-sceptre)]/45'
                          : 'border-black/25 opacity-85 hover:opacity-100'
                      }`}
                      style={{ backgroundColor: sw.color }}
                    />
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
