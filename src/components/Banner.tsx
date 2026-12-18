import { FlaskConical, WifiOff } from 'lucide-react';

import { cn } from '@/lib/utils';

export interface BannerProps {
  message: string;
  tone?: 'testnet' | 'offline' | 'warning';
  className?: string;
}

export function Banner({ message, tone = 'testnet', className }: BannerProps) {
  const styles =
    tone === 'offline'
      ? 'border-b border-[#EABFB5] bg-[#FCECE8] text-[#A83E28] dark:border-[#6A322B] dark:bg-[#361C19] dark:text-[#F29582]'
      : tone === 'warning'
        ? 'border-b border-[#ECCD99] bg-[#FDF3E2] text-[#7A4E0D] dark:border-[#5F441C] dark:bg-[#332512] dark:text-[#F4C16B]'
        : 'border-b border-[#E5DDD0] bg-[#F5EFE4] text-[#4A5361] dark:border-[#2B3648] dark:bg-[#171F2C] dark:text-[#A8B2C1]';

  return (
    <div
      role={tone === 'offline' ? 'alert' : 'status'}
      className={cn('w-full px-4 py-2 text-center text-xs font-medium', styles, className)}
    >
      <div className="mx-auto flex max-w-[430px] items-center justify-center gap-1.5">
        {tone === 'offline' ? (
          <WifiOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        ) : (
          <FlaskConical
            className="h-3.5 w-3.5 shrink-0 text-[#0E7C86] dark:text-[#45BFC9]"
            aria-hidden="true"
          />
        )}
        <span>{message}</span>
      </div>
    </div>
  );
}
