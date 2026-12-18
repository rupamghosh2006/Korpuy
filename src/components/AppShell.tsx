'use client';

import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';

import { Banner } from '@/components/Banner';
import { DevStateSwitcher } from '@/components/DevStateSwitcher';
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
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl px-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0E7C86]"
            >
              {/* Small calm bridge arch mark */}
              <svg
                viewBox="0 0 28 20"
                className="h-5 w-7 text-[#0E7C86] dark:text-[#45BFC9]"
                fill="none"
                aria-hidden="true"
              >
                <path
                  d="M3 16 C6 6, 22 6, 25 16"
                  stroke="currentColor"
                  strokeWidth="3.2"
                  strokeLinecap="round"
                />
                <circle cx="14" cy="7.5" r="2.1" fill="#F2A93B" />
              </svg>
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

      <main className="mx-auto w-full max-w-[430px] px-4 pt-5 pb-20">{children}</main>
    </div>
  );
}
