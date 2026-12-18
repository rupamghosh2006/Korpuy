'use client';

import { AnimatePresence, motion } from 'framer-motion';
import { CheckCircle2, Info, X } from 'lucide-react';

import { cn } from '@/lib/utils';

export interface ToastItem {
  id: string;
  message: string;
  tone?: 'success' | 'info';
}

export function Toast({
  toasts,
  onDismiss,
}: {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}) {
  return (
    <div
      aria-live="polite"
      aria-atomic="true"
      className="pointer-events-none fixed inset-x-0 bottom-5 z-50 flex flex-col items-center gap-2 px-4"
    >
      <AnimatePresence>
        {toasts.map((toast) => (
          <motion.div
            key={toast.id}
            initial={{ opacity: 0, y: 12, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.97 }}
            transition={{ duration: 0.2, ease: 'easeOut' }}
            className={cn(
              'pointer-events-auto flex w-full max-w-[390px] items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm font-medium shadow-md',
              toast.tone === 'info'
                ? 'border-[#D4C9B8] bg-white text-[#1B2433] dark:border-[#3A475E] dark:bg-[#1A2230] dark:text-[#F3EFE6]'
                : 'border-[#B6DEC6] bg-[#1B2433] text-white dark:border-[#255B3F] dark:bg-[#133324] dark:text-[#F3EFE6]',
            )}
          >
            <div className="flex items-center gap-2.5">
              {toast.tone === 'info' ? (
                <Info className="h-4 w-4 shrink-0 text-[#0E7C86]" aria-hidden="true" />
              ) : (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-[#6CD49B]" aria-hidden="true" />
              )}
              <span>{toast.message}</span>
            </div>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              aria-label="Dismiss notification"
              className="flex h-8 w-8 items-center justify-center rounded-lg opacity-75 hover:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0E7C86]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
