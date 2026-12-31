'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useState } from 'react';
import { WORLD_PRESETS, type WorldPreset } from '@terra/world-config';
import { IconArrowRight } from '@/components/shared/Icons';
import { FineTerrainPlate, type TerrainPlateTheme } from './FineTerrainPlate';

const ExplorePreviewModal = dynamic(
  () => import('./ExplorePreviewModal').then((m) => m.ExplorePreviewModal),
  { ssr: false }
);

export function ExploreGallery() {
  const [previewPreset, setPreviewPreset] = useState<WorldPreset | null>(null);

  return (
    <div className="bg-[var(--terra-cream)] pt-32 pb-28 text-[var(--terra-java)]">
      <div className="mx-auto max-w-[1440px] px-6 md:px-12">
        {/* Editorial Header */}
        <div className="grid grid-cols-1 gap-8 border-b border-[var(--terra-border-ink)] pb-12 md:grid-cols-12 md:items-end">
          <div className="md:col-span-7">
            <p className="font-telemetry text-[10px] tracking-[0.28em] text-[var(--terra-sceptre)] uppercase">
              Archive · Synthesized Geographies
            </p>
            <h1 className="font-editorial mt-4 text-5xl leading-[0.98] font-light md:text-7xl">
              Explore Worlds
            </h1>
          </div>
          <p className="text-sm leading-relaxed text-[var(--terra-ink-muted)] md:col-span-5">
            Every plate below is rendered live by the Terra terrain engine — complete with
            hydraulic erosion, multi-island straits, rivers, and lakes. Orbit any study in 3D or
            open it directly in the Atelier.
          </p>
        </div>

        {/* Curated Asymmetric Gallery */}
        <div className="mt-14 grid grid-cols-1 gap-10 md:grid-cols-12">
          {WORLD_PRESETS.map((preset, index) => {
            const spanClass =
              index === 0
                ? 'md:col-span-8'
                : index === 1
                  ? 'md:col-span-4'
                  : index % 3 === 0
                    ? 'md:col-span-7'
                    : 'md:col-span-5';

            const theme: TerrainPlateTheme =
              index % 3 === 0
                ? 'java-cerulean'
                : index % 3 === 1
                  ? 'cerulean-ink'
                  : 'cream-sceptre';

            return (
              <article
                key={preset.id}
                className={`group flex flex-col justify-between border border-[var(--terra-border-ink)] bg-[var(--terra-cream-soft)] shadow-[0_20px_50px_rgba(35,24,21,0.05)] ${spanClass}`}
              >
                <div className="relative aspect-[16/10] w-full overflow-hidden border-b border-[var(--terra-border-ink)]">
                  <FineTerrainPlate
                    config={preset.config}
                    theme={theme}
                    className="transition-transform duration-700 ease-out group-hover:scale-[1.025]"
                  />
                  <div className="pointer-events-none absolute top-4 left-4 rounded-full bg-[var(--terra-java)]/82 px-3 py-1 backdrop-blur-md">
                    <span className="font-telemetry text-[9px] tracking-[0.2em] text-[var(--terra-cream)] uppercase">
                      {preset.coordinatesLabel}
                    </span>
                  </div>
                </div>

                <div className="flex flex-1 flex-col justify-between p-6 md:p-8">
                  <div>
                    <div className="flex items-baseline justify-between gap-4">
                      <h2 className="font-editorial text-3xl font-light text-[var(--terra-java)]">
                        {preset.name}
                      </h2>
                      <span className="font-telemetry text-[10px] tracking-[0.18em] text-[var(--terra-sceptre)] uppercase">
                        {preset.config.general.seed}
                      </span>
                    </div>
                    <p className="font-editorial mt-1 text-base text-[var(--terra-ink-muted)] italic">
                      {preset.subtitle}
                    </p>
                    <p className="mt-4 text-xs leading-relaxed text-[var(--terra-ink-muted)]">
                      {preset.description}
                    </p>
                  </div>

                  <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-[var(--terra-border-ink)] pt-4">
                    <div className="flex gap-4">
                      <span className="font-telemetry text-[10px] text-[var(--terra-ink-muted)]">
                        {preset.config.landmass.islandCount}{' '}
                        {preset.config.landmass.islandCount === 1 ? 'ISLAND' : 'ISLANDS'}
                      </span>
                      <span className="font-telemetry text-[10px] text-[var(--terra-ink-muted)]">
                        {preset.config.terrain.elevationScale}m
                      </span>
                    </div>
                    <div className="flex items-center gap-4">
                      <button
                        type="button"
                        onClick={() => setPreviewPreset(preset)}
                        className="cursor-pointer rounded-full border border-[var(--terra-java)]/24 px-3.5 py-1 font-telemetry text-[9px] tracking-[0.18em] text-[var(--terra-java)] uppercase transition-colors hover:border-[var(--terra-sceptre)] hover:bg-[var(--terra-sceptre)] hover:text-[var(--terra-cream)]"
                      >
                        3D Preview
                      </button>
                      <Link
                        href={`/studio?preset=${preset.id}`}
                        className="inline-flex items-center gap-2 text-[10px] font-medium tracking-[0.22em] text-[var(--terra-sceptre)] uppercase transition-colors hover:text-[var(--terra-java)]"
                      >
                        Open Studio
                        <IconArrowRight />
                      </Link>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </div>

      {previewPreset && (
        <ExplorePreviewModal
          preset={previewPreset}
          onClose={() => setPreviewPreset(null)}
        />
      )}
    </div>
  );
}
