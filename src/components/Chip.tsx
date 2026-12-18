'use client';

import type { ButtonHTMLAttributes, ReactNode } from 'react';

import { cn } from '@/lib/utils';

export type ChipTone = 'default' | 'active' | 'success' | 'warning' | 'error' | 'neutral';

const TONE_CLASSES: Record<ChipTone, string> = {
  default:
    'border-[#D4C9B8] bg-white text-[#1B2433] hover:bg-[#F5EFE4] dark:border-[#3A475E] dark:bg-[#1A2230] dark:text-[#F3EFE6] dark:hover:bg-[#222B3B]',
  active: 'border-[#0E7C86] bg-[#0E7C86] text-white shadow-xs',
  success:
    'border-[#B6DEC6] bg-[#EAF6EE] text-[#1E6B42] dark:border-[#255B3F] dark:bg-[#133324] dark:text-[#7CE0A6]',
  warning:
    'border-[#ECCD99] bg-[#FDF3E2] text-[#7A4E0D] dark:border-[#5F441C] dark:bg-[#332512] dark:text-[#F4C16B]',
  error:
    'border-[#EABFB5] bg-[#FCECE8] text-[#A83E28] dark:border-[#6A322B] dark:bg-[#361C19] dark:text-[#F29582]',
  neutral:
    'border-[#E5DDD0] bg-[#F5EFE4] text-[#454E5B] dark:border-[#2B3648] dark:bg-[#222B3B] dark:text-[#D5DCE6]',
};

export interface ChipProps {
  children: ReactNode;
  tone?: ChipTone;
  interactive?: boolean;
  selected?: boolean;
  className?: string;
  onClick?: ButtonHTMLAttributes<HTMLButtonElement>['onClick'];
  disabled?: boolean;
  ariaLabel?: string;
}

export function Chip({
  children,
  tone = 'default',
  interactive = false,
  selected = false,
  className,
  onClick,
  disabled,
  ariaLabel,
}: ChipProps) {
  const effectiveTone: ChipTone = selected ? 'active' : tone;

  if (interactive || onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        aria-pressed={selected}
        aria-label={ariaLabel}
        className={cn(
          'inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-full border px-4 py-2 text-sm font-semibold transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0E7C86] focus-visible:ring-offset-2 focus-visible:ring-offset-[#FAF6EF] dark:focus-visible:ring-[#45BFC9] dark:focus-visible:ring-offset-[#121821] disabled:opacity-50 cursor-pointer',
          TONE_CLASSES[effectiveTone],
          className,
        )}
      >
        {children}
      </button>
    );
  }

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold',
        TONE_CLASSES[effectiveTone],
        className,
      )}
    >
      {children}
    </span>
  );
}
