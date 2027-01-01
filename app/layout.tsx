import type { Metadata, Viewport } from 'next';
import '@fontsource/cormorant-garamond/300.css';
import '@fontsource/cormorant-garamond/400.css';
import '@fontsource/cormorant-garamond/500.css';
import '@fontsource/cormorant-garamond/600.css';
import '@fontsource/cormorant-garamond/400-italic.css';
import '@fontsource/barlow-condensed/600.css';
import '@fontsource/barlow-condensed/700.css';
import '@fontsource/barlow-condensed/800.css';
import '@fontsource/inter/300.css';
import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import '@fontsource/jetbrains-mono/400.css';
import '@fontsource/jetbrains-mono/500.css';
import './globals.css';

const siteUrl =
  process.env.NEXT_PUBLIC_SITE_URL ??
  (process.env.VERCEL_PROJECT_PRODUCTION_URL
    ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
    : 'http://localhost:3000');

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  applicationName: 'TERRA',
  title: {
    default: 'TERRA — Procedural World Generation Engine',
    template: '%s · TERRA',
  },
  description:
    'A deterministic procedural world-generation engine and interactive 3D creative studio for sculpting eroded islands, rivers, biomes, weather, and settlements locally in your browser.',
  keywords: [
    'procedural terrain generator',
    '3D world generator',
    'heightmap generator',
    'hydraulic erosion',
    'WebGL terrain studio',
    'Three.js procedural island',
  ],
  openGraph: {
    type: 'website',
    siteName: 'TERRA',
    title: 'TERRA — Procedural World Generation Engine',
    description:
      'Deterministic geographies sculpted from pure mathematics. Interactive 3D creative studio running 100% locally in your browser.',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'TERRA — Procedural World Generation Engine',
    description:
      'Deterministic geographies sculpted from pure mathematics. Interactive 3D creative studio running 100% locally in your browser.',
  },
  category: 'technology',
};

export const viewport: Viewport = {
  themeColor: '#231815',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="bg-[var(--terra-java)] text-[var(--terra-cream)] antialiased">
        {children}
      </body>
    </html>
  );
}
