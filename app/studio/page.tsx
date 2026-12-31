import type { Metadata } from 'next';
import { Suspense } from 'react';
import { StudioShell } from '@/components/studio/StudioShell';

export const metadata: Metadata = {
  title: 'Studio',
  description: 'Terra Studio — Interactive procedural world-generation workspace.',
};

export default function StudioPage() {
  return (
    <Suspense
      fallback={
        <div className="flex h-screen items-center justify-center bg-[#c7d6e6] font-editorial text-xl tracking-[0.2em] text-[var(--terra-java)] italic">
          Preparing Terra Atelier…
        </div>
      }
    >
      <StudioShell />
    </Suspense>
  );
}
