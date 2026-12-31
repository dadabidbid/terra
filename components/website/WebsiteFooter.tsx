import Link from 'next/link';
import { ENGINE_VERSION } from '@terra/world-config';

export function WebsiteFooter() {
  return (
    <footer className="border-t border-[var(--terra-border)] bg-[var(--terra-java-deep)] px-6 py-20 md:px-12">
      <div className="mx-auto grid max-w-[1440px] grid-cols-1 gap-12 md:grid-cols-12">
        <div className="md:col-span-5">
          <p className="font-editorial text-2xl font-light tracking-[0.28em] text-[var(--terra-cream)] uppercase">
            Terra
          </p>
          <p className="mt-4 max-w-xs text-xs leading-relaxed text-[var(--terra-text-secondary)]">
            Procedural worlds, shaped from seed and contour.
          </p>
        </div>

        <div className="md:col-span-3">
          <p className="font-telemetry text-[10px] tracking-[0.24em] text-[var(--terra-cerulean)] uppercase">
            Index
          </p>
          <ul className="mt-4 space-y-2.5 text-xs tracking-[0.14em] text-[var(--terra-text-secondary)] uppercase">
            <li>
              <Link href="/" className="transition-colors hover:text-[var(--terra-cream)]">
                Home
              </Link>
            </li>
            <li>
              <Link href="/explore" className="transition-colors hover:text-[var(--terra-cream)]">
                Explore
              </Link>
            </li>
            <li>
              <Link href="/about" className="transition-colors hover:text-[var(--terra-cream)]">
                About
              </Link>
            </li>
            <li>
              <Link href="/studio" className="transition-colors hover:text-[var(--terra-cream)]">
                Studio
              </Link>
            </li>
          </ul>
        </div>

        <div className="md:col-span-4 md:text-right">
          <p className="font-telemetry text-[10px] tracking-[0.24em] text-[var(--terra-cerulean)] uppercase">
            Atelier Edition
          </p>
          <p className="font-telemetry mt-4 text-[11px] text-[var(--terra-text-secondary)]">
            ENGINE v{ENGINE_VERSION} · LOCAL-FIRST
          </p>
          <p className="font-telemetry mt-1 text-[10px] text-[var(--terra-text-muted)]">
            DETERMINISTIC PROCEDURAL GEOGRAPHY
          </p>
        </div>
      </div>
    </footer>
  );
}
