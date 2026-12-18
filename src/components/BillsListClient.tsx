'use client';

import { Plus } from 'lucide-react';
import Link from 'next/link';

import { AppShell } from '@/components/AppShell';
import { BridgeProgress } from '@/components/BridgeProgress';
import { buttonVariants } from '@/components/Button';
import { Chip } from '@/components/Chip';
import { EmptyState } from '@/components/EmptyState';
import { ErrorState } from '@/components/ErrorState';
import { usePreviewState } from '@/components/PreviewStateContext';
import { CardListSkeleton } from '@/components/Skeletons';
import { formatMessage, getMessages } from '@/lib/i18n';
import {
  MOCK_BILLS,
  createFullyPaidMockBill,
  formatCurrencyAmount,
  type BillViewModel,
} from '@/lib/mock';

function BillListSection({
  heading,
  items,
}: {
  heading: string;
  items: BillViewModel[];
}) {
  const m = getMessages();
  if (items.length === 0) return null;

  return (
    <div className="space-y-2.5">
      <h2 className="text-xs font-bold uppercase tracking-wider text-[#5B6472] dark:text-[#A8B2C1]">
        {heading}
      </h2>
      <ul className="space-y-3">
        {items.map((bill) => {
          const paid = bill.shares.reduce((sum, s) => sum + s.amount, 0);
          const isPaid = bill.status === 'complete' || paid >= bill.totalAmount;
          const paidFmt = formatCurrencyAmount(Math.min(paid, bill.totalAmount), bill.currency);
          const totalFmt = formatCurrencyAmount(bill.totalAmount, bill.currency);

          return (
            <li key={bill.slug}>
              <Link
                href={`/b/${encodeURIComponent(bill.slug)}`}
                className="block rounded-[16px] border border-[#E5DDD0] bg-white p-4 shadow-[0_2px_10px_-2px_rgba(27,36,51,0.05)] transition-colors hover:border-[#0E7C86]/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0E7C86] dark:border-[#2B3648] dark:bg-[#1A2230] dark:hover:border-[#45BFC9]/60"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="truncate text-[15px] font-semibold text-[#1B2433] dark:text-[#F3EFE6]">
                        {bill.title}
                      </p>
                      <Chip
                        tone={bill.source === 'live' ? 'active' : 'neutral'}
                        className="px-2 py-0.5 text-[10px]"
                      >
                        {bill.source === 'live' ? m.bills.liveBadge : 'UI preview'}
                      </Chip>
                    </div>
                    <p className="mt-0.5 truncate text-xs text-[#5B6472] dark:text-[#A8B2C1]">
                      {bill.merchantName} · {bill.merchantCity}
                    </p>
                  </div>
                  <Chip tone={isPaid ? 'success' : 'neutral'} className="shrink-0">
                    {isPaid ? m.bill.status.complete : m.bill.status.open}
                  </Chip>
                </div>

                <div className="mt-3">
                  <BridgeProgress
                    total={bill.totalAmount}
                    shares={bill.shares}
                    currency={bill.currency}
                    compact
                    showLegend={false}
                  />
                </div>

                <div className="mt-2.5 flex items-center justify-between text-xs">
                  <span className="tabular-nums font-semibold text-[#1B2433] dark:text-[#F3EFE6]">
                    {formatMessage(m.bills.paidOf, { paid: paidFmt, total: totalFmt })}
                  </span>
                  <span className="text-[#5B6472] dark:text-[#A8B2C1]">
                    {bill.shares.length === 0
                      ? m.bills.contributorsZero
                      : bill.shares.length === 1
                        ? m.bills.contributorsSingular
                        : formatMessage(m.bills.contributorsCount, {
                            count: bill.shares.length,
                          })}
                  </span>
                </div>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function BillsListClient({ liveBills }: { liveBills: BillViewModel[] }) {
  const m = getMessages();
  const { previewState, setPreviewState } = usePreviewState();

  const effectiveLive =
    previewState === 'fully_paid' ? liveBills.map(createFullyPaidMockBill) : liveBills;
  const effectiveMock =
    previewState === 'fully_paid' ? MOCK_BILLS.map(createFullyPaidMockBill) : MOCK_BILLS;

  return (
    <AppShell backHref="/" backLabel={m.nav.home}>
      <div className="space-y-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h1 className="font-heading text-2xl font-semibold text-[#1B2433] dark:text-[#F3EFE6]">
              {m.bills.title}
            </h1>
            <p className="mt-0.5 text-sm text-[#5B6472] dark:text-[#A8B2C1]">{m.bills.subtitle}</p>
          </div>
          <Link href="/new" className={buttonVariants({ variant: 'secondary', size: 'sm' })}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>{m.nav.startBill}</span>
          </Link>
        </div>

        {previewState === 'loading' ? (
          <CardListSkeleton count={3} />
        ) : previewState === 'offline' ? (
          <ErrorState kind="offline" onAction={() => setPreviewState('default')} />
        ) : previewState === 'empty' ||
          (effectiveLive.length === 0 && effectiveMock.length === 0) ? (
          <EmptyState
            title={m.bills.emptyTitle}
            description={m.bills.emptyBody}
            actionLabel={m.bills.startNew}
            actionHref="/new"
          />
        ) : (
          <div className="space-y-6">
            <BillListSection heading="Live Stellar Testnet + Fystack bills" items={effectiveLive} />
            <BillListSection heading="Static design previews (mock data)" items={effectiveMock} />
          </div>
        )}
      </div>
    </AppShell>
  );
}
