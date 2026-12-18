'use client';

import { Check, ChevronDown, SlidersHorizontal, X } from 'lucide-react';
import { useEffect, useState } from 'react';

import { usePreviewState, type PreviewState } from '@/components/PreviewStateContext';
import { getMessages } from '@/lib/i18n';
import { cn } from '@/lib/utils';

const STATE_ORDER: PreviewState[] = [
  'default',
  'loading',
  'empty',
  'offline',
  'fully_paid',
  'error_quote_expired',
  'error_insufficient_usdc',
  'error_kyc_pending',
  'error_payment_failed',
  'error_qr_unsupported',
];

export function DevStateSwitcher() {
  const { previewState, setPreviewState } = usePreviewState();
  const [open, setOpen] = useState(false);
  const [enabled, setEnabled] = useState(process.env.NODE_ENV !== 'production');
  const m = getMessages();

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('dev') === '1' || process.env.NODE_ENV !== 'production') {
      setEnabled(true);
    }
  }, []);

  if (!enabled) return null;

  return (
    <div className="border-b border-[#E5DDD0] bg-[#EFE8DB]/85">
      <div className="mx-auto flex max-w-[430px] items-center justify-between gap-2 px-4 py-1.5">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#5B6472]">
          <SlidersHorizontal className="h-3 w-3 text-[#0E7C86]" aria-hidden="true" />
          <span>{m.devSwitcher.title}</span>
        </span>

        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className={cn(
            'inline-flex min-h-[30px] items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0E7C86]',
            previewState !== 'default'
              ? 'border-[#0E7C86] bg-[#0E7C86] text-white'
              : 'border-[#D4C9B8] bg-white text-[#1B2433] hover:bg-[#FAF6EF]',
          )}
        >
          <span>{m.devSwitcher.options[previewState]}</span>
          <ChevronDown
            className={cn('h-3 w-3 transition-transform', open && 'rotate-180')}
            aria-hidden="true"
          />
        </button>
      </div>

      {open ? (
        <div
          role="dialog"
          aria-label={m.devSwitcher.title}
          className="mx-auto max-w-[430px] px-4 pb-3 pt-1"
        >
          <div className="rounded-[14px] border border-[#D4C9B8] bg-white p-2.5 shadow-md">
            <div className="flex items-center justify-between px-1.5 pb-1.5">
              <p className="text-[11px] font-semibold text-[#5B6472]">{m.devSwitcher.subtitle}</p>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label={m.common.close}
                className="flex h-7 w-7 items-center justify-center rounded-lg text-[#5B6472] hover:bg-[#FAF6EF] cursor-pointer"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
            <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
              {STATE_ORDER.map((stateKey) => {
                const active = previewState === stateKey;
                return (
                  <button
                    key={stateKey}
                    type="button"
                    onClick={() => {
                      setPreviewState(stateKey);
                      setOpen(false);
                    }}
                    className={cn(
                      'flex min-h-[36px] w-full items-center justify-between rounded-xl px-2.5 py-1.5 text-left text-xs font-medium transition-colors cursor-pointer',
                      active
                        ? 'bg-[#E6F4F5] font-semibold text-[#0E7C86]'
                        : 'text-[#1B2433] hover:bg-[#FAF6EF]',
                    )}
                  >
                    <span className="truncate">{m.devSwitcher.options[stateKey]}</span>
                    {active ? <Check className="h-3.5 w-3.5 shrink-0 text-[#0E7C86]" /> : null}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
