'use client';

import { useEffect, useRef } from 'react';
import { createFbm2D, createSimplexNoise2D } from '@terra/core';

/**
 * Retina-grade sculptural topographic silk-wave canvas for the Terra hero.
 *
 * Uses @terra/core deterministic fBm noise to trace gossamer-thin anti-aliased
 * elevation curves across velvet Java Brown, accented softly with Cerulean Blue,
 * Transparent Yellow, and deep Sceptre Red atmospheric depth.
 */
export function TopographicHeroCanvas() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const fbm = createFbm2D(createSimplexNoise2D('TERRA-HERO-ATELIER'), {
      frequency: 1.55,
      octaves: 4,
      persistence: 0.48,
      lacunarity: 2.0,
    });

    let width = 0;
    let height = 0;
    let rafId = 0;
    let pointerX = 0;
    let pointerY = 0;
    let smoothX = 0;
    let smoothY = 0;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const onPointerMove = (e: PointerEvent) => {
      pointerX = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
      pointerY = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
    };

    const draw = (timeMs: number) => {
      if (width === 0 || height === 0) return;

      smoothX += (pointerX - smoothX) * 0.035;
      smoothY += (pointerY - smoothY) * 0.035;
      const phase = prefersReduced ? 0 : timeMs * 0.000045;

      // 1. Velvet Java Brown base
      ctx.fillStyle = '#231815';
      ctx.fillRect(0, 0, width, height);

      // 2. Subtle luxury chiaroscuro studio lighting (Sceptre Red + Potting Soil + Cerulean whisper)
      const cx = width * (0.5 + smoothX * 0.04);
      const cy = height * (0.48 + smoothY * 0.03);

      const oxbloodGlow = ctx.createRadialGradient(
        width * 0.24,
        height * 0.28,
        0,
        width * 0.24,
        height * 0.28,
        Math.max(width, height) * 0.62
      );
      oxbloodGlow.addColorStop(0, 'rgba(77, 14, 18, 0.42)');
      oxbloodGlow.addColorStop(0.55, 'rgba(74, 46, 39, 0.16)');
      oxbloodGlow.addColorStop(1, 'rgba(35, 24, 21, 0)');
      ctx.fillStyle = oxbloodGlow;
      ctx.fillRect(0, 0, width, height);

      const ceruleanMist = ctx.createRadialGradient(
        width * 0.78,
        height * 0.68,
        0,
        width * 0.78,
        height * 0.68,
        Math.max(width, height) * 0.58
      );
      ceruleanMist.addColorStop(0, 'rgba(165, 188, 214, 0.14)');
      ceruleanMist.addColorStop(0.55, 'rgba(165, 188, 214, 0.04)');
      ceruleanMist.addColorStop(1, 'rgba(35, 24, 21, 0)');
      ctx.fillStyle = ceruleanMist;
      ctx.fillRect(0, 0, width, height);

      // 3. Gossamer parametric elevation contours across the canvas
      const lineCount = 30;
      const sampleSteps = Math.max(90, Math.min(180, Math.floor(width / 9)));
      const bandTop = height * 0.18;
      const bandBottom = height * 0.92;
      const bandSpan = bandBottom - bandTop;

      ctx.lineWidth = 0.85;

      for (let i = 0; i < lineCount; i += 1) {
        const t = i / (lineCount - 1);
        const baseY = bandTop + t * bandSpan;

        // Soft vertical fade at top & bottom edges
        const edgeFade = Math.sin(t * Math.PI);
        // Subtle color blend: upper contours carry Cerulean mist, central/lower carry warm Transparent Yellow
        const useCerulean = i % 3 === 0;
        const alpha = (0.06 + edgeFade * 0.22) * (useCerulean ? 0.95 : 0.8);

        ctx.strokeStyle = useCerulean
          ? `rgba(165, 188, 214, ${alpha.toFixed(3)})`
          : `rgba(245, 239, 198, ${alpha.toFixed(3)})`;

        ctx.beginPath();

        for (let s = 0; s <= sampleSteps; s += 1) {
          const u = s / sampleSteps;
          const x = u * width;

          // Center-weighted sculptural ridge envelope (rises gently toward center, settles at edges)
          const dx = u - 0.5;
          const dy = t - 0.52;
          const distFromCenter = Math.hypot(dx * 1.45, dy * 1.25);
          const ridgeEnvelope = Math.exp(-distFromCenter * distFromCenter * 2.1);

          const n = fbm(
            u * 1.9 + phase + smoothX * 0.08,
            t * 1.45 - phase * 0.6 + smoothY * 0.05
          );
          const displacement = (n * 54 + ridgeEnvelope * -34) * (0.35 + edgeFade * 0.75);
          const y = baseY + displacement;

          if (s === 0) {
            ctx.moveTo(x, y);
          } else {
            ctx.lineTo(x, y);
          }
        }

        ctx.stroke();
      }

      // 4. Subtle central radial focus vignette so the centered TERRA wordmark breathes cleanly
      const centerHaze = ctx.createRadialGradient(
        cx,
        cy,
        0,
        cx,
        cy,
        Math.min(width, height) * 0.42
      );
      centerHaze.addColorStop(0, 'rgba(35, 24, 21, 0.44)');
      centerHaze.addColorStop(0.65, 'rgba(35, 24, 21, 0.14)');
      centerHaze.addColorStop(1, 'rgba(35, 24, 21, 0)');
      ctx.fillStyle = centerHaze;
      ctx.fillRect(0, 0, width, height);

      if (!prefersReduced) {
        rafId = window.requestAnimationFrame(draw);
      }
    };

    resize();
    window.addEventListener('resize', resize);
    if (!prefersReduced) {
      window.addEventListener('pointermove', onPointerMove, { passive: true });
    }
    rafId = window.requestAnimationFrame(draw);

    return () => {
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', onPointerMove);
      window.cancelAnimationFrame(rafId);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      className="block h-full w-full"
      aria-hidden="true"
    />
  );
}
