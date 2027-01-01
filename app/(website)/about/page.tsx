import type { Metadata } from 'next';
import Link from 'next/link';
import { ENGINE_VERSION, WORLD_PRESETS } from '@terra/world-config';
import { IconArrowRight } from '@/components/shared/Icons';
import { FineTerrainPlate } from '@/components/website/FineTerrainPlate';

export const metadata: Metadata = {
  title: 'About',
  description: 'Architecture, geomorphology, and philosophy behind the Terra world-generation studio.',
};

const CAPABILITIES = [
  {
    number: 'I',
    name: 'Strict Determinism',
    body: 'Every world originates from an FNV-1a hashed 32-bit seed and isolated Mulberry32 child streams inside a dedicated Web Worker. Identical seeds and configurations produce bit-identical worlds.',
  },
  {
    number: 'II',
    name: 'Natural Geomorphology & Erosion',
    body: 'Combines hierarchical multi-island archipelagos, pure organic tectonic uplift, specialty landforms, particle-droplet hydraulic erosion, and thermal talus relaxation for authentic ridges and valleys.',
  },
  {
    number: 'III',
    name: 'Hydrology, Climate & Biomes',
    body: 'Fixed-datum sea levels, pit-breaching watershed rivers, organic recessed inland lakes, coastal-distance moisture propagation, elevation lapse cooling, and an 11-biome classification registry.',
  },
  {
    number: 'IV',
    name: 'Non-Destructive 3D Atelier',
    body: 'Full-bleed Three.js studio with endless GLSL Fresnel ocean water, live rain and snowfall, atmospheric mist, GPU-instanced forests and settlements, 7 non-destructive 3D sculpt brushes with Undo, turntable showcase mode, local IndexedDB archiving, and PNG/JSON/OBJ/GLB export.',
  },
];

export default function AboutPage() {
  const featuredStudy = WORLD_PRESETS[0]!;
  const archipelagoStudy = WORLD_PRESETS[1]!;

  return (
    <div className="bg-[var(--terra-java)] pt-32 pb-28 text-[var(--terra-cream)]">
      <div className="mx-auto max-w-[1440px] px-6 md:px-12">
        {/* Monograph Header */}
        <div className="grid grid-cols-1 gap-12 border-b border-[var(--terra-border)] pb-16 md:grid-cols-12">
          <div className="md:col-span-7">
            <p className="font-telemetry text-[10px] tracking-[0.28em] text-[var(--terra-cerulean)] uppercase">
              Monograph · Philosophy &amp; Craft
            </p>
            <h1 className="font-editorial mt-4 text-5xl leading-[1.0] font-light md:text-7xl">
              Crafted like an architectural instrument.
            </h1>
          </div>
          <div className="flex flex-col justify-end space-y-5 md:col-span-5">
            <p className="text-sm leading-relaxed text-[var(--terra-text-secondary)]">
              Terra approaches procedural geography with editorial restraint and physical fidelity —
              running 100% locally in your browser with zero external AI APIs, zero cloud lock-in,
              and complete creative authorship over every peak, river, and forest.
            </p>
            <p className="font-telemetry text-[10px] tracking-[0.22em] text-[var(--terra-cerulean)] uppercase">
              ENGINE v{ENGINE_VERSION} · LOCAL-FIRST · WEBGL + WEB WORKERS
            </p>
          </div>
        </div>

        {/* Live Eroded Engine Diptych */}
        <div className="mt-16 grid grid-cols-1 gap-8 md:grid-cols-12">
          <div className="border border-[var(--terra-border)] bg-[var(--terra-java-deep)] p-4 md:col-span-7 md:p-6">
            <div className="aspect-[16/10] w-full overflow-hidden border border-[var(--terra-border)]">
              <FineTerrainPlate config={featuredStudy.config} theme="java-cerulean" />
            </div>
            <div className="mt-4 flex items-baseline justify-between">
              <span className="font-editorial text-xl font-light italic text-[var(--terra-cream)]">
                Plate I — {featuredStudy.name}
              </span>
              <span className="font-telemetry text-[10px] tracking-[0.18em] text-[var(--terra-cerulean)] uppercase">
                HYDRAULIC EROSION · {featuredStudy.config.general.seed}
              </span>
            </div>
          </div>

          <div className="border border-[var(--terra-java)]/15 bg-[var(--terra-cream)] p-4 text-[var(--terra-java)] md:col-span-5 md:p-6">
            <div className="aspect-[16/12] w-full overflow-hidden border border-[var(--terra-java)]/15">
              <FineTerrainPlate config={archipelagoStudy.config} theme="cream-sceptre" />
            </div>
            <div className="mt-4 flex items-baseline justify-between">
              <span className="font-editorial text-xl font-light italic">
                Plate II — {archipelagoStudy.name}
              </span>
              <span className="font-telemetry text-[10px] tracking-[0.18em] text-[var(--terra-sceptre)] uppercase">
                5 ISLANDS · STRAITS
              </span>
            </div>
          </div>
        </div>

        {/* Four Core Engineering Pillars */}
        <div className="mt-16 grid grid-cols-1 gap-px border border-[var(--terra-border)] bg-[var(--terra-border)] md:grid-cols-2">
          {CAPABILITIES.map((item) => (
            <section key={item.number} className="bg-[var(--terra-java)] p-8 md:p-12">
              <span className="font-editorial text-lg text-[var(--terra-cerulean)] italic">
                {item.number}
              </span>
              <h2 className="font-editorial mt-5 text-3xl font-light text-[var(--terra-cream)]">
                {item.name}
              </h2>
              <p className="mt-4 max-w-lg text-sm leading-relaxed text-[var(--terra-text-secondary)]">
                {item.body}
              </p>
            </section>
          ))}
        </div>

        {/* Atelier Callout */}
        <div className="mt-16 flex flex-wrap items-center justify-between gap-6 bg-[var(--terra-sceptre)] p-8 md:p-12">
          <div>
            <p className="font-telemetry text-[10px] tracking-[0.24em] text-[var(--terra-cerulean)] uppercase">
              Interactive 3D Atelier
            </p>
            <p className="font-editorial mt-2 text-3xl font-light text-[var(--terra-cream)]">
              Sculpt, erode, and export your own worlds in Terra Studio.
            </p>
          </div>
          <Link
            href="/studio"
            className="inline-flex items-center gap-3 rounded-full bg-[var(--terra-cream)] px-7 py-3 text-[10px] font-medium tracking-[0.22em] text-[var(--terra-java)] uppercase transition-colors hover:bg-[var(--terra-cerulean)]"
          >
            Open Studio
            <IconArrowRight />
          </Link>
        </div>
      </div>
    </div>
  );
}
