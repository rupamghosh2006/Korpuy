'use client';

import { useId } from 'react';

import { CURRENCY_META, type SupportedCurrency } from '@/lib/mock';
import { cn } from '@/lib/utils';

export interface AmountInputProps {
  label: string;
  value: string;
  onChange: (next: string) => void;
  currency: SupportedCurrency;
  helperText?: string | undefined;
  errorText?: string | undefined;
  id?: string | undefined;
  disabled?: boolean | undefined;
  placeholder?: string | undefined;
  className?: string | undefined;
}

export function AmountInput({
  label,
  value,
  onChange,
  currency,
  helperText,
  errorText,
  id,
  disabled,
  placeholder,
  className,
}: AmountInputProps) {
  const generatedId = useId();
  const inputId = id ?? `amount-${generatedId}`;
  const helperId = `${inputId}-helper`;
  const errorId = `${inputId}-error`;
  const meta = CURRENCY_META[currency];

  return (
    <div className={cn('space-y-1.5', className)}>
      <label
        htmlFor={inputId}
        className="block text-sm font-semibold text-[#1B2433] dark:text-[#F3EFE6]"
      >
        {label}
      </label>

      <div
        className={cn(
          'flex min-h-[52px] items-center rounded-[12px] border bg-white px-3.5 transition-colors focus-within:ring-2 focus-within:ring-[#0E7C86] dark:bg-[#121821] dark:focus-within:ring-[#45BFC9]',
          errorText ? 'border-[#C8553D]' : 'border-[#D4C9B8] dark:border-[#3A475E]',
        )}
      >
        {currency !== 'VND' ? (
          <span
            className="mr-1.5 select-none text-lg font-semibold text-[#5B6472] dark:text-[#A8B2C1]"
            aria-hidden="true"
          >
            {meta.symbol}
          </span>
        ) : null}

        <input
          id={inputId}
          type="text"
          inputMode={meta.decimals === 0 ? 'numeric' : 'decimal'}
          value={value}
          disabled={disabled}
          placeholder={placeholder}
          aria-invalid={Boolean(errorText)}
          aria-describedby={errorText ? errorId : helperText ? helperId : undefined}
          onChange={(e) => onChange(e.target.value)}
          className="tabular-nums w-full bg-transparent py-2.5 text-xl font-bold text-[#1B2433] placeholder:font-normal placeholder:text-[#8A929E] focus:outline-none disabled:opacity-60 dark:text-[#F3EFE6]"
        />

        <span className="ml-2 shrink-0 rounded-md bg-[#FAF6EF] px-2 py-1 text-xs font-semibold text-[#5B6472] dark:bg-[#222B3B] dark:text-[#D5DCE6]">
          {currency === 'VND' ? `${meta.symbol} ${currency}` : currency}
        </span>
      </div>

      {errorText ? (
        <p id={errorId} role="alert" className="text-xs font-medium text-[#A83E28] dark:text-[#F29582]">
          {errorText}
        </p>
      ) : helperText ? (
        <p id={helperId} className="tabular-nums text-xs text-[#5B6472] dark:text-[#A8B2C1]">
          {helperText}
        </p>
      ) : null}
    </div>
  );
}
