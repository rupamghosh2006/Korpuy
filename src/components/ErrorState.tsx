import {
  AlertCircle,
  Clock,
  QrCode,
  ShieldAlert,
  Wallet,
  WifiOff,
} from 'lucide-react';

import { Button } from '@/components/Button';
import { formatMessage, getMessages } from '@/lib/i18n';
import { cn } from '@/lib/utils';

export type KorpuyErrorKind =
  | 'quote_expired'
  | 'insufficient_usdc'
  | 'kyc_pending'
  | 'payment_failed'
  | 'qr_unsupported'
  | 'offline';

export interface ErrorStateProps {
  kind: KorpuyErrorKind;
  onAction: () => void;
  neededUsdc?: string;
  failureReason?: string;
  customTitle?: string;
  customMessage?: string;
  customActionLabel?: string;
  className?: string;
}

export function ErrorState({
  kind,
  onAction,
  neededUsdc = '82.68',
  failureReason = 'The transfer timed out while waiting for network confirmation.',
  customTitle,
  customMessage,
  customActionLabel,
  className,
}: ErrorStateProps) {
  const m = getMessages();

  const spec = (() => {
    switch (kind) {
      case 'quote_expired':
        return {
          title: m.errors.quoteExpired.title,
          message: m.errors.quoteExpired.message,
          action: m.errors.quoteExpired.action,
          icon: Clock,
          tone: 'warning' as const,
        };
      case 'insufficient_usdc':
        return {
          title: m.errors.insufficientUsdc.title,
          message: formatMessage(m.errors.insufficientUsdc.message, { needed: neededUsdc }),
          action: m.errors.insufficientUsdc.action,
          icon: Wallet,
          tone: 'warning' as const,
        };
      case 'kyc_pending':
        return {
          title: m.errors.kycPending.title,
          message: m.errors.kycPending.message,
          action: m.errors.kycPending.action,
          icon: ShieldAlert,
          tone: 'warning' as const,
        };
      case 'payment_failed':
        return {
          title: m.errors.paymentFailed.title,
          message: formatMessage(m.errors.paymentFailed.message, { reason: failureReason }),
          action: m.errors.paymentFailed.action,
          icon: AlertCircle,
          tone: 'error' as const,
        };
      case 'qr_unsupported':
        return {
          title: m.errors.qrUnsupported.title,
          message: m.errors.qrUnsupported.message,
          action: m.errors.qrUnsupported.action,
          icon: QrCode,
          tone: 'error' as const,
        };
      case 'offline':
        return {
          title: m.errors.offline.title,
          message: m.errors.offline.message,
          action: m.errors.offline.action,
          icon: WifiOff,
          tone: 'error' as const,
        };
    }
  })();

  const Icon = spec.icon;
  const isWarning = spec.tone === 'warning';

  return (
    <div
      role="alert"
      className={cn(
        'rounded-[16px] border p-4',
        isWarning
          ? 'border-[#ECCD99] bg-[#FDF3E2] text-[#7A4E0D] dark:border-[#5F441C] dark:bg-[#332512] dark:text-[#F4C16B]'
          : 'border-[#EABFB5] bg-[#FCECE8] text-[#A83E28] dark:border-[#6A322B] dark:bg-[#361C19] dark:text-[#F29582]',
        className,
      )}
    >
      <div className="flex items-start gap-3">
        <div
          className={cn(
            'mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl',
            isWarning
              ? 'bg-[#F2A93B]/25 text-[#7A4E0D] dark:bg-[#F2A93B]/20 dark:text-[#F4C16B]'
              : 'bg-[#C8553D]/15 text-[#A83E28] dark:bg-[#C8553D]/25 dark:text-[#F29582]',
          )}
        >
          <Icon className="h-5 w-5" aria-hidden="true" />
        </div>
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-bold text-[#1B2433] dark:text-[#F3EFE6]">
            {customTitle ?? spec.title}
          </h3>
          <p className="mt-1 text-sm leading-relaxed text-[#454E5B] dark:text-[#D5DCE6]">
            {customMessage ?? spec.message}
          </p>
        </div>
      </div>

      <Button
        onClick={onAction}
        variant={isWarning ? 'primary' : 'danger'}
        fullWidth
        className="mt-4"
      >
        {customActionLabel ?? spec.action}
      </Button>
    </div>
  );
}
