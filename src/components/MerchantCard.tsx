import { CheckCircle2, MapPin, Store } from 'lucide-react';

import { Chip } from '@/components/Chip';
import { getMessages } from '@/lib/i18n';
import { cn } from '@/lib/utils';

export interface MerchantCardProps {
  merchantName: string;
  city: string;
  currency: string;
  title?: string | undefined;
  note?: string | undefined;
  verified?: boolean | undefined;
  className?: string | undefined;
}

export function MerchantCard({
  merchantName,
  city,
  currency,
  title,
  note,
  verified = true,
  className,
}: MerchantCardProps) {
  const m = getMessages();

  return (
    <section
      className={cn(
        'rounded-[16px] border border-[#E5DDD0] bg-white p-4 shadow-[0_2px_10px_-2px_rgba(27,36,51,0.06)] dark:border-[#2B3648] dark:bg-[#1A2230]',
        className,
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#E6F4F5] text-[#0E7C86] dark:bg-[#13353D] dark:text-[#45BFC9]">
            <Store className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <p className="truncate text-sm font-semibold text-[#1B2433] dark:text-[#F3EFE6]">
                {merchantName}
              </p>
              {verified ? (
                <span
                  title={m.common.verifiedMerchant}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#1E6B42] dark:text-[#7CE0A6]"
                >
                  <CheckCircle2
                    className="h-3.5 w-3.5 shrink-0 text-[#2E8B57] dark:text-[#6CD49B]"
                    aria-hidden="true"
                  />
                  <span className="sr-only">{m.common.verifiedMerchant}</span>
                </span>
              ) : null}
            </div>
            <p className="mt-0.5 flex items-center gap-1 text-xs text-[#5B6472] dark:text-[#A8B2C1]">
              <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{city}</span>
            </p>
          </div>
        </div>

        <Chip tone="neutral" className="shrink-0">
          {currency}
        </Chip>
      </div>

      {title ? (
        <h1 className="font-heading mt-3 text-[22px] font-semibold leading-snug text-[#1B2433] dark:text-[#F3EFE6]">
          {title}
        </h1>
      ) : null}

      {note ? (
        <p className="mt-2 rounded-xl bg-[#FAF6EF] px-3 py-2.5 text-sm leading-relaxed text-[#454E5B] dark:bg-[#121821] dark:text-[#D5DCE6]">
          {note}
        </p>
      ) : null}
    </section>
  );
}
