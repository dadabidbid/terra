import type { Metadata } from 'next';
import { ExploreGallery } from '@/components/website/ExploreGallery';

export const metadata: Metadata = {
  title: 'Explore',
  description: 'Survey deterministic procedural world presets synthesized live by the Terra engine.',
};

export default function ExplorePage() {
  return <ExploreGallery />;
}
