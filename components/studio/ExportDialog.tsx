'use client';

import { useRef, useState } from 'react';
import {
  exportBiomeMapPng,
  exportHeightmapPng,
  exportTerrainGlb,
  exportTerrainObj,
  exportViewportPreviewPng,
  exportWorldConfigJson,
} from '@terra/export';
import { parseImportedWorldConfigJson } from '@terra/serialization';
import type { GeneratedWorldData, WorldConfig } from '@terra/world-config';

interface ExportDialogProps {
  open: boolean;
  worldName: string;
  config: WorldConfig;
  worldData: GeneratedWorldData | null;
  viewportCanvas: HTMLCanvasElement | null;
  onClose: () => void;
  onImportConfig: (name: string, config: WorldConfig, warning?: string) => void;
  onNotice: (message: string) => void;
}

export function ExportDialog({
  open,
  worldName,
  config,
  worldData,
  viewportCanvas,
  onClose,
  onImportConfig,
  onNotice,
}: ExportDialogProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const runExport = async (label: string, fn: () => Promise<void> | void) => {
    setBusy(label);
    setError(null);
    try {
      await fn();
      onNotice(`Exported ${label}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : `Failed to export ${label}.`);
    } finally {
      setBusy(null);
    }
  };

  const handleImportFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setError(null);
    try {
      const text = await file.text();
      const parsed = parseImportedWorldConfigJson(text);
      if (!parsed.ok) {
        setError(parsed.error);
        return;
      }
      const warning = parsed.engineVersionMatches
        ? undefined
        : `Imported from v${parsed.sourceEngineVersion}; regenerated with current engine.`;
      onImportConfig(parsed.name, parsed.config, warning);
      onClose();
    } catch {
      setError('Unable to read the selected configuration file.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--terra-java-deep)]/50 p-4 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-label="Export and Import World"
    >
      <div className="w-full max-w-xl border border-[var(--terra-java)]/15 bg-[var(--terra-cream)] text-[var(--terra-java)] shadow-[0_32px_90px_rgba(35,24,21,0.28)]">
        <div className="flex items-baseline justify-between border-b border-[var(--terra-java)]/12 px-8 py-6">
          <div>
            <p className="text-[9px] tracking-[0.28em] text-[var(--terra-sceptre)] uppercase">
              Editions &amp; Transfer
            </p>
            <h2 className="font-editorial mt-1 text-3xl font-light">Export &amp; Import</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex cursor-pointer items-center gap-2 text-[9px] tracking-[0.22em] uppercase opacity-65 hover:opacity-100"
          >
            Close
            <span className="flex h-5 w-5 items-center justify-center rounded-full border border-[var(--terra-java)]/25 text-[11px]">
              ×
            </span>
          </button>
        </div>

        <div className="space-y-6 px-8 py-7">
          {error && (
            <div className="bg-[var(--terra-sceptre)] p-3.5 text-xs text-[var(--terra-cream)]">
              {error}
            </div>
          )}

          <div>
            <p className="text-[10px] tracking-[0.22em] text-[var(--terra-ink-muted)] uppercase">
              Export “{worldName}” ({config.general.resolution}×{config.general.resolution})
            </p>
            <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <ExportActionButton
                title="Heightmap PNG"
                subtitle="Normalized grayscale elevation"
                disabled={!worldData || busy !== null}
                busy={busy === 'Heightmap PNG'}
                onClick={() =>
                  worldData &&
                  void runExport('Heightmap PNG', () => exportHeightmapPng(worldData, worldName))
                }
              />
              <ExportActionButton
                title="Biome Map PNG"
                subtitle="Canonical color-coded biomes"
                disabled={!worldData || busy !== null}
                busy={busy === 'Biome Map PNG'}
                onClick={() =>
                  worldData &&
                  void runExport('Biome Map PNG', () => exportBiomeMapPng(worldData, worldName))
                }
              />
              <ExportActionButton
                title="Viewport Preview PNG"
                subtitle="Current 3D studio frame"
                disabled={!viewportCanvas || busy !== null}
                busy={busy === 'Viewport Preview PNG'}
                onClick={() =>
                  void runExport('Viewport Preview PNG', () =>
                    exportViewportPreviewPng(viewportCanvas, worldName)
                  )
                }
              />
              <ExportActionButton
                title="World Config JSON"
                subtitle="Versioned reproducible seed"
                disabled={busy !== null}
                busy={busy === 'World Config JSON'}
                onClick={() =>
                  void runExport('World Config JSON', () => exportWorldConfigJson(config, worldName))
                }
              />
              <ExportActionButton
                title="3D Terrain (.OBJ)"
                subtitle="Wavefront mesh for Blender / Unreal"
                disabled={!worldData || busy !== null}
                busy={busy === '3D Terrain (.OBJ)'}
                onClick={() =>
                  worldData &&
                  void runExport('3D Terrain (.OBJ)', () =>
                    exportTerrainObj(worldData, config, worldName)
                  )
                }
              />
              <ExportActionButton
                title="3D Scene (.GLB)"
                subtitle="Binary GLTF with colors & ocean"
                disabled={!worldData || busy !== null}
                busy={busy === '3D Scene (.GLB)'}
                onClick={() =>
                  worldData &&
                  void runExport('3D Scene (.GLB)', () =>
                    exportTerrainGlb(worldData, config, worldName)
                  )
                }
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[var(--terra-java)]/12 pt-5">
            <div>
              <p className="text-[10px] tracking-[0.22em] text-[var(--terra-ink-muted)] uppercase">
                Import Seed JSON
              </p>
              <p className="mt-1 text-xs text-[var(--terra-ink-muted)]">
                Reproduce any previously exported Terra world.
              </p>
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              onChange={(e) => void handleImportFile(e)}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="cursor-pointer rounded-full bg-[var(--terra-java)] px-5 py-2 text-[10px] tracking-[0.2em] text-[var(--terra-cream)] uppercase transition-colors hover:bg-[var(--terra-sceptre)]"
            >
              Choose File…
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function ExportActionButton({
  title,
  subtitle,
  disabled,
  busy,
  onClick,
}: {
  title: string;
  subtitle: string;
  disabled: boolean;
  busy: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="group cursor-pointer border border-[var(--terra-java)]/14 bg-[var(--terra-cream-soft)] p-4 text-left transition-all duration-200 hover:border-[var(--terra-sceptre)] hover:bg-[var(--terra-cerulean)]/20 disabled:cursor-not-allowed disabled:opacity-45"
    >
      <p className="font-editorial text-xl font-normal text-[var(--terra-java)] group-hover:text-[var(--terra-sceptre)]">
        {busy ? 'Exporting…' : title}
      </p>
      <p className="mt-0.5 text-[11px] text-[var(--terra-ink-muted)]">{subtitle}</p>
    </button>
  );
}
