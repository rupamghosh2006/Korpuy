import { Check, Loader2, X } from 'lucide-react';

import { getMessages } from '@/lib/i18n';
import { cn } from '@/lib/utils';

export type StepperStage = 0 | 1 | 2 | 3 | 4;
// 0 = Locking the rate (active)
// 1 = Signing (active)
// 2 = Sending on Stellar (active)
// 3 = Paying the merchant (active)
// 4 = All complete

export interface StatusStepperProps {
  currentStage: StepperStage;
  failedAtStage?: number | null;
  className?: string;
}

export function StatusStepper({
  currentStage,
  failedAtStage = null,
  className,
}: StatusStepperProps) {
  const m = getMessages();
  const steps = [
    m.paySheet.stepper.locking,
    m.paySheet.stepper.signing,
    m.paySheet.stepper.sending,
    m.paySheet.stepper.paying,
  ];

  return (
    <ol aria-label="Payment progress" className={cn('space-y-2.5', className)}>
      {steps.map((label, idx) => {
        const isFailed = failedAtStage === idx;
        const isDone = !isFailed && currentStage > idx;
        const isActive = !isFailed && currentStage === idx;

        return (
          <li key={label} className="flex items-center gap-3">
            <span
              aria-hidden="true"
              className={cn(
                'flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-xs font-bold transition-colors duration-200',
                isDone && 'border-[#2E8B57] bg-[#2E8B57] text-white',
                isActive && 'border-[#0E7C86] bg-[#E6F4F5] text-[#0E7C86]',
                isFailed && 'border-[#C8553D] bg-[#FCECE8] text-[#A83E28]',
                !isDone && !isActive && !isFailed && 'border-[#D4C9B8] bg-white text-[#5B6472]',
              )}
            >
              {isDone ? (
                <Check className="h-4 w-4" strokeWidth={2.5} />
              ) : isFailed ? (
                <X className="h-4 w-4" strokeWidth={2.5} />
              ) : isActive ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                idx + 1
              )}
            </span>

            <span
              className={cn(
                'text-sm',
                isDone && 'font-semibold text-[#1E6B42]',
                isActive && 'font-semibold text-[#1B2433]',
                isFailed && 'font-semibold text-[#A83E28]',
                !isDone && !isActive && !isFailed && 'text-[#5B6472]',
              )}
            >
              {label}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
