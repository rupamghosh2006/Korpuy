import type { LucideIcon } from 'lucide-react';

import { Button } from '@/components/Button';
import { KorpuyLogo } from '@/components/KorpuyLogo';
import { cn } from '@/lib/utils';

export interface EmptyStateProps {
  title: string;
  description: string;
  icon?: LucideIcon;
  actionLabel?: string;
  onAction?: () => void;
  actionHref?: string;
  className?: string;
}

export function EmptyState({
  title,
  description,
  icon: Icon,
  actionLabel,
  onAction,
  actionHref,
  className,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        'flex flex-col items-center rounded-[16px] border border-[#E5DDD0] bg-white px-6 py-8 text-center shadow-[0_2px_10px_-2px_rgba(27,36,51,0.05)] dark:border-[#2B3648] dark:bg-[#1A2230]',
        className,
      )}
    >
      {Icon ? (
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FAF6EF] text-[#0E7C86] dark:bg-[#222B3B] dark:text-[#45BFC9]">
          <Icon className="h-6 w-6" aria-hidden="true" />
        </div>
      ) : (
        <KorpuyLogo size="md" />
      )}
      <h3 className="font-heading mt-3.5 text-lg font-semibold text-[#1B2433] dark:text-[#F3EFE6]">
        {title}
      </h3>
      <p className="mt-1.5 max-w-[280px] text-sm leading-relaxed text-[#5B6472] dark:text-[#A8B2C1]">
        {description}
      </p>
      {actionLabel && onAction ? (
        <Button onClick={onAction} className="mt-5" variant="primary">
          {actionLabel}
        </Button>
      ) : actionLabel && actionHref ? (
        <a
          href={actionHref}
          className="mt-5 inline-flex min-h-[44px] items-center justify-center rounded-[12px] bg-[#0E7C86] px-5 py-2.5 text-[15px] font-semibold text-white transition-colors hover:bg-[#0A646C]"
        >
          {actionLabel}
        </a>
      ) : null}
    </div>
  );
}
