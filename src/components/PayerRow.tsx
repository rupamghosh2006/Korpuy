import { ChevronRight } from 'lucide-react';
import Link from 'next/link';

import { Avatar } from '@/components/Avatar';
import { Chip, type ChipTone } from '@/components/Chip';
import { getMessages } from '@/lib/i18n';
import { formatCurrencyAmount, type BillShare, type SupportedCurrency } from '@/lib/mock';

function statusChipInfo(status: BillShare['status']): { label: string; tone: ChipTone } {
  const m = getMessages();
  switch (status) {
    case 'completed':
      return { label: m.bill.status.settled, tone: 'success' };
    case 'processing':
      return { label: m.bill.status.inProgress, tone: 'warning' };
    case 'failed':
      return { label: m.errors.paymentFailed.title, tone: 'error' };
    default:
      return { label: m.bill.status.pending, tone: 'neutral' };
  }
}

export interface PayerRowProps {
  share: BillShare;
  billSlug: string;
  currency: SupportedCurrency | string;
}

export function PayerRow({ share, billSlug, currency }: PayerRowProps) {
  const m = getMessages();
  const statusInfo = statusChipInfo(share.status);

  return (
    <li className="py-3 first:pt-1 last:pb-1">
      <Link
        href={`/b/${encodeURIComponent(billSlug)}/receipt/${encodeURIComponent(share.id)}`}
        className="group flex min-h-[48px] items-center justify-between gap-3 rounded-xl px-1.5 py-1.5 transition-colors hover:bg-[#FAF6EF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0E7C86] dark:hover:bg-[#222B3B]"
      >
        <div className="flex min-w-0 items-center gap-3">
          <Avatar name={share.name} color={share.color} size="md" />
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <p className="truncate text-[15px] font-semibold text-[#1B2433] dark:text-[#F3EFE6]">
                {share.name}
              </p>
              {share.status !== 'completed' ? (
                <Chip tone={statusInfo.tone}>{statusInfo.label}</Chip>
              ) : null}
            </div>
            <p className="text-xs text-[#5B6472] dark:text-[#A8B2C1]">{share.timeLabel}</p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2 text-right">
          <div>
            <p className="tabular-nums text-[15px] font-semibold text-[#1B2433] dark:text-[#F3EFE6]">
              {formatCurrencyAmount(share.amount, currency)}
            </p>
            <p className="tabular-nums text-xs text-[#5B6472] dark:text-[#A8B2C1]">
              {share.usdcAmount} USDC
            </p>
          </div>
          <span className="sr-only">{m.bill.viewReceipt}</span>
          <ChevronRight
            className="h-4 w-4 text-[#5B6472] transition-transform group-hover:translate-x-0.5 dark:text-[#A8B2C1]"
            aria-hidden="true"
          />
        </div>
      </Link>
    </li>
  );
}
