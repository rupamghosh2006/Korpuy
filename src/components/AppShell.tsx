'use client';

import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';

import { Banner } from '@/components/Banner';
import { DevStateSwitcher } from '@/components/DevStateSwitcher';
import { KorpuyLogo } from '@/components/KorpuyLogo';
import { usePreviewState } from '@/components/PreviewStateContext';
import { ThemeToggle } from '@/components/ThemeToggle';
import { getMessages } from '@/lib/i18n';
import { cn } from '@/lib/utils';

export interface AppShellProps {
  children: ReactNode;
  backHref?: string;
  backLabel?: string;
}

export function AppShell({ children, backHref, backLabel }: AppShellProps) {
  const m = getMessages();
  const pathname = usePathname();
  const { previewState } = usePreviewState();
  const isOffline = previewState === 'offline';

  return (
    <div className="min-h-screen bg-[#FAF6EF] text-[#1B2433] transition-colors duration-200 dark:bg-[#121821] dark:text-[#F3EFE6]">
      <Banner
        message={isOffline ? m.banner.offline : m.banner.testnet}
        tone={isOffline ? 'offline' : 'testnet'}
      />
      <DevStateSwitcher />

      <header className="sticky top-0 z-20 border-b border-[#E5DDD0] bg-[#FAF6EF]/95 backdrop-blur-sm transition-colors duration-200 dark:border-[#2B3648] dark:bg-[#121821]/95">
        <div className="mx-auto flex max-w-[430px] items-center justify-between gap-2 px-4 py-2.5">
          <div className="flex items-center gap-1.5">
            {backHref ? (
              <Link
                href={backHref}
                aria-label={backLabel ?? m.nav.back}
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-[#1B2433] transition-colors hover:bg-[#EFE8DB] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0E7C86] dark:text-[#F3EFE6] dark:hover:bg-[#222B3B]"
              >
                <ArrowLeft className="h-5 w-5" aria-hidden="true" />
              </Link>
            ) : null}

            <Link
              href="/"
              className="inline-flex min-h-[44px] items-center gap-2.5 rounded-xl px-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0E7C86]"
            >
              <KorpuyLogo size="sm" />
              <span className="font-heading text-xl font-semibold tracking-tight text-[#1B2433] dark:text-[#F3EFE6]">
                {m.brand.name}
              </span>
            </Link>
          </div>

          <nav aria-label="Main navigation" className="flex items-center gap-1">
            <Link
              href="/bills"
              className={cn(
                'inline-flex min-h-[44px] items-center rounded-xl px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0E7C86]',
                pathname === '/bills'
                  ? 'bg-[#E6F4F5] font-semibold text-[#0E7C86] dark:bg-[#13353D] dark:text-[#6ED6DF]'
                  : 'text-[#5B6472] hover:bg-[#EFE8DB] hover:text-[#1B2433] dark:text-[#A8B2C1] dark:hover:bg-[#222B3B] dark:hover:text-[#F3EFE6]',
              )}
            >
              {m.nav.myBills}
            </Link>
            <ThemeToggle />
          </nav>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[430px] px-4 pt-5 pb-12">{children}</main>

      <footer className="border-t border-[#E5DDD0] bg-[#FAF6EF] transition-colors duration-200 dark:border-[#2B3648] dark:bg-[#121821]">
        <div className="mx-auto flex max-w-[430px] items-center justify-between gap-3 px-4 py-4">
          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0E7C86]"
          >
            <KorpuyLogo size="xs" />
            <div className="leading-tight">
              <p className="font-heading text-sm font-semibold text-[#1B2433] dark:text-[#F3EFE6]">
                {m.brand.name}
              </p>
              <p className="text-[11px] text-[#5B6472] dark:text-[#A8B2C1]">{m.brand.tagline}</p>
            </div>
          </Link>
          <span className="shrink-0 text-[11px] font-medium text-[#5B6472] dark:text-[#A8B2C1]">
            {m.common.demoBadge}
          </span>
        </div>
      </footer>
    </div>
  );
}
