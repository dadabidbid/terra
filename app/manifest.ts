import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'TERRA — Procedural World Generation Engine',
    short_name: 'TERRA',
    description:
      'Deterministic browser-based procedural world-generation engine and interactive 3D creative studio.',
    start_url: '/',
    display: 'standalone',
    background_color: '#231815',
    theme_color: '#231815',
    icons: [
      {
        src: '/icon.svg',
        sizes: 'any',
        type: 'image/svg+xml',
      },
    ],
  };
}
