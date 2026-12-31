'use client';

import Link from 'next/link';
import { useEffect, useMemo } from 'react';
import { Canvas } from '@react-three/fiber';
import { generateWorld } from '@terra/core';
import type { WorldPreset } from '@terra/world-config';
import { IconArrowRight } from '@/components/shared/Icons';
import { TerrainScene } from '@/components/viewport/TerrainScene';
import { ViewportErrorBoundary } from '@/components/viewport/ViewportErrorBoundary';

interface ExplorePreviewModalProps {
  preset: WorldPreset;
  onClose: () => void;
}

/**
 * Lazy-loaded interactive 3D world preview modal for the Explore gallery.
 * Generates a crisp 128x128 preview synchronously on open so visitors can
 * orbit the preset immediately before opening full-resolution Terra Studio.
 */
export function ExplorePreviewModal({ preset, onClose }: ExplorePreviewModalProps) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const previewConfig = useMemo(
    () => ({
      ...preset.config,
      general: { ...preset.config.general, resolution: 128 as const },
    }),
    [preset]
  );

  const generated = useMemo(() => generateWorld(previewConfig), [previewConfig]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--terra-java-deep)]/85 p-4 backdrop-blur-md md:p-8"
      role="dialog"
      aria-modal="true"
      aria-label={`3D preview of ${preset.name}`}
    >
      <div className="flex h-[82vh] w-full max-w-5xl flex-col border border-[var(--terra-border-strong)] bg-[var(--terra-java)] text-[var(--terra-cream)] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[var(--terra-border)] px-6 py-4">
          <div>
            <p className="font-telemetry text-[10px] tracking-[0.24em] text-[var(--terra-cerulean)] uppercase">
              Interactive 3D Preview · {preset.coordinatesLabel}
            </p>
            <h2 className="font-editorial mt-1 text-3xl font-light">{preset.name}</h2>
          </div>

          <div className="flex items-center gap-3">
            <Link
              href={`/studio?preset=${preset.id}`}
              className="inline-flex items-center gap-2 rounded-full bg-[var(--terra-cream)] px-5 py-2 font-telemetry text-[10px] tracking-[0.2em] text-[var(--terra-java)] uppercase transition-colors hover:bg-[var(--terra-cerulean)]"
            >
              Open in Studio
              <IconArrowRight />
            </Link>
            <button
              type="button"
              onClick={onClose}
              className="cursor-pointer border border-[var(--terra-border)] px-3 py-2 font-telemetry text-[10px] tracking-[0.18em] text-[var(--terra-text-secondary)] uppercase hover:border-[var(--terra-cream)] hover:text-[var(--terra-cream)]"
            >
              Close
            </button>
          </div>
        </div>

        <div className="relative flex-1 bg-[var(--terra-java-deep)]">
          <ViewportErrorBoundary>
            <Canvas
              shadows
              dpr={[1, 1.75]}
              camera={{ position: [9.2, 7.6, 9.6], fov: 40, near: 0.1, far: 100 }}
              gl={{ antialias: true }}
            >
              <TerrainScene
                worldData={generated.data}
                config={previewConfig}
                cameraCommand={null}
              />
            </Canvas>
          </ViewportErrorBoundary>

          <div className="pointer-events-none absolute right-4 bottom-4 bg-[var(--terra-java)]/80 px-3 py-1.5 backdrop-blur-sm">
            <span className="font-telemetry text-[9px] tracking-[0.18em] text-[var(--terra-text-muted)] uppercase">
              Drag Orbit · Scroll Zoom · Esc Close
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
