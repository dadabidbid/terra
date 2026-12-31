'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { WORLD_PRESETS, type WorldPreset } from '@terra/world-config';
import { IconArrowRight } from '@/components/shared/Icons';
import { FineTerrainPlate, type TerrainPlateTheme } from './FineTerrainPlate';
import type { HeroMood } from './Hero3DScene';
import { TopographicHeroCanvas } from './TopographicHeroCanvas';

const Hero3DScene = dynamic(
  () => import('./Hero3DScene').then((mod) => mod.Hero3DScene),
  {
    ssr: false,
    loading: () => <TopographicHeroCanvas />,
  }
);

const ExplorePreviewModal = dynamic(
  () => import('./ExplorePreviewModal').then((m) => m.ExplorePreviewModal),
  { ssr: false }
);

const CRAFT_PILLARS = [
  {
    index: 'I',
    title: 'Erosion',
    caption: 'Hydraulic & thermal carving',
  },
  {
    index: 'II',
    title: 'Hydrology',
    caption: 'Watershed rivers & lakes',
  },
  {
    index: 'III',
    title: 'Sculpting',
    caption: 'Non-destructive 3D brushes',
  },
  {
    index: 'IV',
    title: 'Editions',
    caption: 'PNG, OBJ, GLB & archive',
  },
];

export function HomeExperience() {
  const pageRef = useRef<HTMLDivElement | null>(null);
  const [activePresetIdx, setActivePresetIdx] = useState(0);
  const [heroMood, setHeroMood] = useState<HeroMood>('nocturne');
  const [previewPreset, setPreviewPreset] = useState<WorldPreset | null>(null);
  const activePreset = WORLD_PRESETS[activePresetIdx] ?? WORLD_PRESETS[0]!;
  const isCeruleanHero = heroMood === 'cerulean';

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced || !pageRef.current) return;

    gsap.registerPlugin(ScrollTrigger);

    const ctx = gsap.context(() => {
      gsap.from('[data-hero-reveal]', {
        y: 22,
        opacity: 0,
        duration: 1.05,
        stagger: 0.14,
        ease: 'power3.out',
        clearProps: 'transform,opacity',
      });

      gsap.utils.toArray<HTMLElement>('[data-scroll-reveal]').forEach((el) => {
        gsap.from(el, {
          y: 28,
          opacity: 0,
          duration: 0.85,
          ease: 'power3.out',
          clearProps: 'transform,opacity',
          scrollTrigger: {
            trigger: el,
            start: 'top 84%',
            once: true,
          },
        });
      });
    }, pageRef);

    return () => ctx.revert();
  }, []);

  const plateTheme: TerrainPlateTheme =
    activePresetIdx % 3 === 0
      ? 'java-cerulean'
      : activePresetIdx % 3 === 1
        ? 'cerulean-ink'
        : 'cream-sceptre';

  return (
    <div ref={pageRef}>
      {/* HERO — Live Cinematic 3D Terra Island emerging from mist + centered TERRA wordmark */}
      <section
        className={`relative flex min-h-screen flex-col items-center justify-center overflow-hidden px-6 pt-16 transition-colors duration-700 ${
          isCeruleanHero ? 'bg-[#c3d4e5]' : 'bg-[var(--terra-java)]'
        }`}
      >
        {/* Live 3D procedural island backdrop (with TopographicHeroCanvas instant fallback) */}
        <div className="pointer-events-none absolute inset-0">
          <Hero3DScene mood={heroMood} />
          {/* Gentle central radial scrim so centered TERRA wordmark reads with effortless poise */}
          <div
            className="absolute inset-0 transition-opacity duration-700"
            style={{
              background: isCeruleanHero
                ? 'radial-gradient(circle at 50% 48%, rgba(195,212,229,0.52) 0%, rgba(195,212,229,0.12) 52%, rgba(195,212,229,0.34) 100%)'
                : 'radial-gradient(circle at 50% 48%, rgba(28,19,17,0.48) 0%, rgba(28,19,17,0.14) 55%, rgba(28,19,17,0.62) 100%)',
            }}
          />
        </div>

        {/* Delicate inset editorial framing */}
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-6 border transition-colors duration-700 md:inset-10 ${
            isCeruleanHero ? 'border-[var(--terra-java)]/15' : 'border-[var(--terra-border)]'
          }`}
        />

        {/* Centerpiece */}
        <div className="relative z-10 mx-auto flex max-w-4xl flex-col items-center text-center">
          <h1
            data-hero-reveal
            className={`font-editorial text-[clamp(4.75rem,14vw,12rem)] leading-[0.88] font-light tracking-[0.18em] uppercase transition-colors duration-700 select-none ${
              isCeruleanHero
                ? 'text-[var(--terra-java)] drop-shadow-[0_4px_24px_rgba(245,239,198,0.45)]'
                : 'text-[var(--terra-cream)] drop-shadow-[0_8px_36px_rgba(24,16,14,0.55)]'
            }`}
          >
            Terra
          </h1>

          <p
            data-hero-reveal
            className={`font-editorial mt-5 text-lg font-light tracking-[0.06em] italic transition-colors duration-700 sm:text-2xl ${
              isCeruleanHero
                ? 'text-[var(--terra-java)]/82'
                : 'text-[var(--terra-cream)]/86'
            }`}
          >
            Procedural worlds, shaped from seed and contour.
          </p>

          <div data-hero-reveal className="mt-10 flex items-center gap-6">
            <Link
              href="/studio"
              className={`group inline-flex items-center gap-3 rounded-full px-7 py-3 text-[10px] font-medium tracking-[0.24em] uppercase transition-all duration-300 ${
                isCeruleanHero
                  ? 'bg-[var(--terra-java)] text-[var(--terra-cream)] hover:bg-[var(--terra-sceptre)]'
                  : 'bg-[var(--terra-cream)] text-[var(--terra-java)] hover:bg-[var(--terra-sceptre)] hover:text-[var(--terra-cream)]'
              }`}
            >
              Enter Studio
              <IconArrowRight className="transition-transform duration-300 group-hover:translate-x-1" />
            </Link>
            <Link
              href="/explore"
              className={`border-b pb-1 text-[10px] font-medium tracking-[0.24em] uppercase transition-colors ${
                isCeruleanHero
                  ? 'border-[var(--terra-java)]/45 text-[var(--terra-java)] hover:border-[var(--terra-sceptre)] hover:text-[var(--terra-sceptre)]'
                  : 'border-[var(--terra-border-cerulean)] text-[var(--terra-cerulean)] hover:border-[var(--terra-cream)] hover:text-[var(--terra-cream)]'
              }`}
            >
              Explore
            </Link>
          </div>
        </div>

        {/* Quiet bottom scroll hairline */}
        <div
          data-hero-reveal
          className="absolute bottom-10 left-1/2 z-10 flex -translate-x-1/2 flex-col items-center gap-3"
        >
          <span
            className={`font-telemetry text-[9px] tracking-[0.34em] uppercase transition-colors duration-700 ${
              isCeruleanHero ? 'text-[var(--terra-java)]/65' : 'text-[var(--terra-cream)]/60'
            }`}
          >
            Scroll
          </span>
          <span
            className={`h-7 w-px bg-gradient-to-b to-transparent ${
              isCeruleanHero ? 'from-[var(--terra-java)]/55' : 'from-[var(--terra-cerulean)]/75'
            }`}
          />
        </div>

        {/* Whisper-quiet Hero Atmosphere Switch (Montfort Night / Cerulean Day) */}
        <div
          data-hero-reveal
          className={`absolute right-10 bottom-10 z-10 hidden items-center gap-2 rounded-full border px-3 py-1.5 backdrop-blur-md transition-colors duration-500 sm:flex md:right-14 ${
            isCeruleanHero
              ? 'border-[var(--terra-java)]/16 bg-[var(--terra-cream)]/78 text-[var(--terra-java)]'
              : 'border-[var(--terra-cream)]/16 bg-[var(--terra-java)]/75 text-[var(--terra-cream)]'
          }`}
        >
          <button
            type="button"
            onClick={() => setHeroMood('nocturne')}
            aria-label="Nocturne atmosphere"
            className={`cursor-pointer rounded-full px-2.5 py-0.5 text-[9px] tracking-[0.2em] uppercase transition-colors ${
              heroMood === 'nocturne'
                ? 'bg-[var(--terra-sceptre)] text-[var(--terra-cream)]'
                : 'opacity-65 hover:opacity-100'
            }`}
          >
            Nocturne
          </button>
          <button
            type="button"
            onClick={() => setHeroMood('cerulean')}
            aria-label="Cerulean Mist atmosphere"
            className={`cursor-pointer rounded-full px-2.5 py-0.5 text-[9px] tracking-[0.2em] uppercase transition-colors ${
              heroMood === 'cerulean'
                ? 'bg-[var(--terra-sceptre)] text-[var(--terra-cream)]'
                : 'opacity-65 hover:opacity-100'
            }`}
          >
            Cerulean
          </button>
        </div>
      </section>

      {/* CHAPTER 01 — Transparent Yellow Editorial Gallery (#F5EFC6) */}
      <section className="bg-[var(--terra-cream)] text-[var(--terra-java)]">
        <div data-scroll-reveal className="mx-auto max-w-[1440px] px-6 py-24 md:px-12 md:py-32">
          <div className="flex items-end justify-between border-b border-[var(--terra-border-ink)] pb-5">
            <div>
              <span className="font-telemetry text-[10px] tracking-[0.28em] text-[var(--terra-sceptre)] uppercase">
                01 · Curated Geographies
              </span>
              <h2 className="font-editorial mt-2 text-4xl font-light tracking-[-0.01em] md:text-5xl">
                World Studies
              </h2>
            </div>
            <span className="font-telemetry hidden text-[10px] tracking-[0.22em] text-[var(--terra-ink-muted)] uppercase sm:inline">
              {activePreset.coordinatesLabel}
            </span>
          </div>

          <div className="mt-14 grid grid-cols-1 gap-12 lg:grid-cols-12 lg:items-center">
            {/* Editorial Archetype Directory */}
            <div className="lg:col-span-6">
              <ul className="divide-y divide-[var(--terra-border-ink)] border-b border-[var(--terra-border-ink)]">
                {WORLD_PRESETS.map((preset, index) => {
                  const isActive = index === activePresetIdx;
                  return (
                    <li key={preset.id} className="py-3.5">
                      <div className="flex flex-wrap items-baseline justify-between gap-3">
                        <button
                          type="button"
                          onMouseEnter={() => setActivePresetIdx(index)}
                          onFocus={() => setActivePresetIdx(index)}
                          onClick={() => setActivePresetIdx(index)}
                          className={`font-editorial cursor-pointer text-left text-3xl leading-tight font-light transition-colors duration-200 md:text-[2.45rem] ${
                            isActive
                              ? 'text-[var(--terra-sceptre)] italic'
                              : 'text-[var(--terra-java)]/75 hover:text-[var(--terra-java)]'
                          }`}
                        >
                          {preset.name}
                        </button>

                        {isActive ? (
                          <div className="flex items-center gap-4">
                            <button
                              type="button"
                              onClick={() => setPreviewPreset(preset)}
                              className="cursor-pointer font-telemetry text-[10px] tracking-[0.2em] text-[var(--terra-java)] uppercase underline-offset-4 hover:text-[var(--terra-sceptre)] hover:underline"
                            >
                              [ 3D Preview ]
                            </button>
                            <Link
                              href={`/studio?preset=${preset.id}`}
                              className="font-telemetry text-[10px] tracking-[0.2em] text-[var(--terra-sceptre)] uppercase underline-offset-4 hover:underline"
                            >
                              [ Open Studio ]
                            </Link>
                          </div>
                        ) : (
                          <span className="font-telemetry text-[10px] tracking-[0.18em] text-[var(--terra-ink-muted)] uppercase">
                            0{index + 1}
                          </span>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>

            {/* Museum-Framed Retina Hillshaded Plate powered by real generateWorld() */}
            <div className="lg:col-span-6">
              <div className="border border-[var(--terra-border-ink)] bg-[var(--terra-cream-soft)] p-4 shadow-[0_24px_60px_rgba(35,24,21,0.08)] md:p-6">
                <div className="aspect-[16/11] w-full overflow-hidden border border-[var(--terra-border-ink)]">
                  <FineTerrainPlate config={activePreset.config} theme={plateTheme} />
                </div>

                <div className="terra-ruler-ticks-ink mt-4 h-1.5 w-full opacity-55" />

                <div className="mt-5 flex flex-wrap items-baseline justify-between gap-4">
                  <div>
                    <p className="font-editorial text-2xl font-normal text-[var(--terra-java)]">
                      {activePreset.subtitle}
                    </p>
                    <p className="mt-1.5 max-w-md text-xs leading-relaxed text-[var(--terra-ink-muted)]">
                      {activePreset.description}
                    </p>
                  </div>
                  <div className="text-right">
                    <span className="font-telemetry block text-[10px] tracking-[0.2em] text-[var(--terra-sceptre)] uppercase">
                      {activePreset.config.general.seed}
                    </span>
                    <span className="font-telemetry mt-1 block text-[9px] tracking-[0.16em] text-[var(--terra-ink-muted)] uppercase">
                      {activePreset.config.landmass.islandCount}{' '}
                      {activePreset.config.landmass.islandCount === 1 ? 'Island' : 'Islands'} ·{' '}
                      {activePreset.config.terrain.elevationScale}m
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* CHAPTER 02 — Sceptre Red (#4D0E12) & Cerulean Blue (#A5BCD6) Atelier Diptych */}
      <section className="relative bg-[var(--terra-sceptre)] text-[var(--terra-cream)]">
        <div data-scroll-reveal className="mx-auto max-w-[1440px] px-6 py-24 md:px-12 md:py-32">
          <div className="grid grid-cols-1 gap-14 lg:grid-cols-12 lg:items-center">
            {/* Soft Cerulean Framed Plate powered by real eroded Mountainous Island */}
            <div className="lg:col-span-5">
              <div className="bg-[var(--terra-cerulean)] p-5 md:p-7">
                <div className="aspect-[4/5] w-full overflow-hidden border border-[var(--terra-java)]/20">
                  <FineTerrainPlate
                    config={WORLD_PRESETS[2]?.config ?? activePreset.config}
                    theme="cerulean-ink"
                  />
                </div>
                <div className="mt-4 flex items-center justify-between text-[var(--terra-java)]">
                  <span className="font-telemetry text-[10px] tracking-[0.22em] uppercase">
                    PLATE III · TWIN MASSIF
                  </span>
                  <span className="font-telemetry text-[10px] tracking-[0.18em] uppercase opacity-75">
                    61°49′N 06°47′W
                  </span>
                </div>
              </div>
            </div>

            {/* Poetic Editorial Composition */}
            <div className="lg:col-span-7 lg:pl-8">
              <p className="font-telemetry text-[10px] tracking-[0.28em] text-[var(--terra-cerulean)] uppercase">
                02 · The Craft
              </p>
              <h2 className="font-editorial mt-5 text-5xl leading-[1.02] font-light text-[var(--terra-cream)] md:text-7xl">
                The quiet geometry of living terrain.
              </h2>
              <p className="mt-6 max-w-lg text-sm leading-relaxed text-[var(--terra-cream)]/78">
                Designed as an instrument for digital world-builders — uniting deterministic
                algorithms, atmospheric craft, and complete creative control inside one browser
                studio.
              </p>

              {/* 4-Pillar Hairline Index */}
              <div className="mt-12 grid grid-cols-2 gap-6 border-t border-[var(--terra-cream)]/20 pt-8 sm:grid-cols-4">
                {CRAFT_PILLARS.map((pillar) => (
                  <div key={pillar.index}>
                    <span className="font-editorial text-sm text-[var(--terra-cerulean)] italic">
                      {pillar.index}
                    </span>
                    <p className="font-condensed mt-2 text-2xl font-semibold tracking-[0.06em] text-[var(--terra-cream)] uppercase">
                      {pillar.title}
                    </p>
                    <p className="mt-1 text-[11px] text-[var(--terra-cream)]/68">
                      {pillar.caption}
                    </p>
                  </div>
                ))}
              </div>

              <div className="mt-12 flex flex-wrap items-center gap-6">
                <Link
                  href="/studio"
                  className="group inline-flex items-center gap-3 rounded-full bg-[var(--terra-cream)] px-7 py-3 text-[10px] font-medium tracking-[0.22em] text-[var(--terra-java)] uppercase transition-colors hover:bg-[var(--terra-cerulean)]"
                >
                  Open Terra Studio
                  <IconArrowRight className="transition-transform duration-300 group-hover:translate-x-1" />
                </Link>
                <Link
                  href="/about"
                  className="text-[10px] tracking-[0.24em] text-[var(--terra-cerulean)] uppercase underline-offset-4 hover:underline"
                >
                  Read Philosophy
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {previewPreset && (
        <ExplorePreviewModal
          preset={previewPreset}
          onClose={() => setPreviewPreset(null)}
        />
      )}
    </div>
  );
}
