import type { ReactNode } from 'react';
import { WebsiteFooter } from '@/components/website/WebsiteFooter';
import { WebsiteNav } from '@/components/navigation/WebsiteNav';

export default function WebsiteLayout({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen bg-[var(--terra-java)] text-[var(--terra-cream)]">
      <WebsiteNav />
      <main>{children}</main>
      <WebsiteFooter />
    </div>
  );
}
