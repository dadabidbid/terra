'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { IconMenu } from '@/components/shared/Icons';

const NAV_LINKS = [
  { href: '/explore', label: 'Explore' },
  { href: '/about', label: 'About' },
];

export function WebsiteNav() {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    if (!mobileOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileOpen]);

  return (
    <header className="pointer-events-none fixed inset-x-0 top-0 z-40 px-6 pt-5 md:px-10">
      <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-4">
        {/* Left frosted brand pill */}
        <Link
          href="/"
          className="pointer-events-auto rounded-full border border-[var(--terra-cream)]/16 bg-[var(--terra-java)]/78 px-5 py-2 font-editorial text-lg tracking-[0.32em] text-[var(--terra-cream)] uppercase shadow-[0_8px_28px_rgba(0,0,0,0.22)] backdrop-blur-xl transition-opacity hover:opacity-85"
        >
          Terra
        </Link>

        {/* Center frosted navigation pill */}
        <nav
          aria-label="Primary navigation"
          className="pointer-events-auto hidden items-center gap-9 rounded-full border border-[var(--terra-cream)]/16 bg-[var(--terra-java)]/78 px-7 py-2.5 shadow-[0_8px_28px_rgba(0,0,0,0.22)] backdrop-blur-xl md:flex"
        >
          {NAV_LINKS.map((item) => {
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`relative pb-0.5 text-[10px] font-medium tracking-[0.24em] uppercase transition-colors ${
                  active
                    ? 'text-[var(--terra-cream)]'
                    : 'text-[var(--terra-cream)]/72 hover:text-[var(--terra-cerulean)]'
                }`}
              >
                {item.label}
                {active && (
                  <span className="absolute inset-x-0 -bottom-1 h-[1.5px] bg-[var(--terra-cerulean)]" />
                )}
              </Link>
            );
          })}
        </nav>

        {/* Right CTA pill */}
        <div className="pointer-events-auto flex items-center gap-3">
          <Link
            href="/studio"
            className="hidden rounded-full border border-[var(--terra-cream)]/20 bg-[var(--terra-cream)] px-6 py-2.5 text-[10px] font-medium tracking-[0.22em] text-[var(--terra-java)] uppercase shadow-[0_8px_28px_rgba(0,0,0,0.2)] transition-all duration-300 hover:border-[var(--terra-sceptre)] hover:bg-[var(--terra-sceptre)] hover:text-[var(--terra-cream)] md:inline-flex"
          >
            Open Studio
          </Link>

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-full border border-[var(--terra-cream)]/18 bg-[var(--terra-java)]/82 text-[var(--terra-cream)] backdrop-blur-xl md:hidden"
            aria-label="Toggle navigation menu"
            aria-expanded={mobileOpen}
          >
            <IconMenu />
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="pointer-events-auto mx-auto mt-3 max-w-sm rounded-2xl border border-[var(--terra-cream)]/18 bg-[var(--terra-java)]/94 px-6 py-6 shadow-2xl backdrop-blur-xl md:hidden">
          <div className="flex flex-col gap-5">
            {NAV_LINKS.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className="text-xs tracking-[0.24em] text-[var(--terra-cream)] uppercase"
              >
                {item.label}
              </Link>
            ))}
            <Link
              href="/studio"
              onClick={() => setMobileOpen(false)}
              className="inline-flex w-fit rounded-full bg-[var(--terra-sceptre)] px-5 py-2 text-[11px] tracking-[0.2em] text-[var(--terra-cream)] uppercase"
            >
              Open Studio
            </Link>
          </div>
        </div>
      )}
    </header>
  );
}
