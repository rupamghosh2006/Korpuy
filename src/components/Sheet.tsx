'use client';

import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';
import { useEffect, useRef, type ReactNode } from 'react';

import { KorpuyLogo } from '@/components/KorpuyLogo';
import { cn } from '@/lib/utils';

export interface SheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: ReactNode;
  className?: string;
}

export function Sheet({ open, onClose, title, subtitle, children, className }: SheetProps) {
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const focusTimer = setTimeout(() => {
      closeBtnRef.current?.focus();
    }, 40);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      clearTimeout(focusTimer);
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open ? (
        <div
          className="fixed inset-0 z-40 flex items-end justify-center sm:items-center"
          role="dialog"
          aria-modal="true"
          aria-labelledby="sheet-title"
        >
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={onClose}
            className="fixed inset-0 bg-[#1B2433]/45 backdrop-blur-[2px]"
          />

          {/* Bottom Sheet / Centered Card */}
          <motion.div
            initial={{ y: 36, opacity: 0.96 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 32, opacity: 0 }}
            transition={{ duration: 0.22, ease: 'easeOut' }}
            className={cn(
              'relative z-10 flex max-h-[90dvh] w-full max-w-[430px] flex-col overflow-hidden rounded-t-[20px] border border-[#E5DDD0] bg-[#FAF6EF] shadow-[0_-8px_32px_-4px_rgba(27,36,51,0.18)] dark:border-[#2B3648] dark:bg-[#121821] sm:rounded-[20px]',
              className,
            )}
          >
            {/* Grabber handle */}
            <div className="flex justify-center pt-2.5 sm:hidden" aria-hidden="true">
              <span className="h-1 w-10 rounded-full bg-[#D4C9B8] dark:bg-[#3A475E]" />
            </div>

            <div className="flex items-start justify-between gap-3 border-b border-[#E5DDD0] bg-white px-5 py-4 dark:border-[#2B3648] dark:bg-[#1A2230]">
              <div className="flex items-start gap-3">
                <KorpuyLogo size="sm" className="mt-0.5" />
                <div>
                  <h2
                    id="sheet-title"
                    className="font-heading text-lg font-semibold leading-snug text-[#1B2433] dark:text-[#F3EFE6]"
                  >
                    {title}
                  </h2>
                  {subtitle ? (
                    <p className="mt-0.5 text-xs text-[#5B6472] dark:text-[#A8B2C1]">{subtitle}</p>
                  ) : null}
                </div>
              </div>

              <button
                ref={closeBtnRef}
                type="button"
                onClick={onClose}
                aria-label="Close sheet"
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[#5B6472] transition-colors hover:bg-[#F5EFE4] hover:text-[#1B2433] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0E7C86] dark:text-[#A8B2C1] dark:hover:bg-[#222B3B] dark:hover:text-[#F3EFE6] cursor-pointer"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <div className="overflow-y-auto px-5 py-5">{children}</div>
          </motion.div>
        </div>
      ) : null}
    </AnimatePresence>
  );
}
