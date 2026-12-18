'use client';

import {
  AlertCircle,
  Check,
  Clock,
  ExternalLink,
  Share2,
} from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';

import { AppShell } from '@/components/AppShell';
import { Avatar } from '@/components/Avatar';
import { Button, buttonVariants } from '@/components/Button';
import { EmptyState } from '@/components/EmptyState';
import { ErrorState } from '@/components/ErrorState';
import { usePreviewState } from '@/components/PreviewStateContext';
import { SkeletonBox } from '@/components/Skeletons';
import { StatusStepper, type StepperStage } from '@/components/StatusStepper';
import { receiptDetailToViewModel } from '@/lib/bill-adapter';
import { formatMessage, getMessages } from '@/lib/i18n';
import type { ReceiptDetail } from '@/lib/korpuy-service';
import {
  formatCurrencyAmount,
  getMockBillBySlug,
  readStoredSharesForBill,
  shortenTxId,
  type ReceiptViewModel,
} from '@/lib/mock';

export function ReceiptViewClient({
  initialReceipt,
  billSlug,
  shareId,
  isLiveBackend,
}: {
  initialReceipt: ReceiptViewModel | null;
  billSlug: string;
  shareId: string;
  isLiveBackend: boolean;
}) {
  const m = getMessages();
  const { previewState, setPreviewState, showToast } = usePreviewState();
  const [receipt, setReceipt] = useState<ReceiptViewModel | null>(initialReceipt);

  // Hydrate locally saved share receipt if created in this browser
  useEffect(() => {
    if (receipt) return;
    const storedShares = readStoredSharesForBill(billSlug);
    const matched = storedShares.find((s) => s.id === shareId);
    if (!matched) return;
    const mockBill = getMockBillBySlug(billSlug);
    const total = mockBill?.totalAmount ?? matched.amount;
    setReceipt({
      shareId: matched.id,
      billSlug,
      billTitle: mockBill?.title ?? 'Shared family bill',
      merchantName: mockBill?.merchantName ?? 'Family clinic',
      merchantCity: mockBill?.merchantCity ?? 'Vietnam',
      currency: mockBill?.currency ?? 'VND',
      totalAmount: total,
      payerName: matched.name,
      payerColor: matched.color,
      amountPaid: matched.amount,
      usdcAmount: matched.usdcAmount,
      sharePercent: total > 0 ? Math.round((matched.amount / total) * 100) : 100,
      status: matched.status,
      txHash: matched.txHash,
      depositExplorerUrl: matched.depositExplorerUrl,
      memo: matched.memo,
      updatedAtLabel: matched.timeLabel,
    });
  }, [billSlug, receipt, shareId]);

  // Poll live receipt while Stellar / Fystack settlement is still processing
  useEffect(() => {
    if (!isLiveBackend || !receipt) return;
    if (receipt.status !== 'processing' && receipt.status !== 'pending') return;

    const timer = setInterval(async () => {
      try {
        const res = await fetch(`/api/payments/${encodeURIComponent(receipt.shareId)}`, {
          cache: 'no-store',
        });
        if (res.ok) {
          const updated = (await res.json()) as ReceiptDetail;
          setReceipt(receiptDetailToViewModel(updated, receipt.totalAmount));
        }
      } catch {
        // Retry cleanly on next interval
      }
    }, 3000);

    return () => clearInterval(timer);
  }, [isLiveBackend, receipt]);

  const effectiveStatus =
    previewState === 'error_payment_failed' ? 'failed' : (receipt?.status ?? 'completed');

  const stepperStage: StepperStage =
    effectiveStatus === 'completed'
      ? 4
      : effectiveStatus === 'processing'
        ? 3
        : effectiveStatus === 'pending'
          ? 1
          : 2;

  async function handleShareReceipt() {
    if (!receipt) return;
    const url = typeof window !== 'undefined' ? window.location.href : '';
    const text = `${receipt.payerName} paid ${formatCurrencyAmount(
      receipt.amountPaid,
      receipt.currency,
    )} toward ${receipt.merchantName}.`;

    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({ title: m.brand.name, text, url });
        return;
      } catch {
        // Fall through to clipboard copy
      }
    }
    await navigator.clipboard.writeText(`${text} ${url}`.trim());
    showToast(m.receipt.receiptCopied);
  }

  return (
    <AppShell backHref={`/b/${encodeURIComponent(billSlug)}`} backLabel={m.nav.backToBill}>
      {previewState === 'loading' ? (
        <div className="space-y-4">
          <SkeletonBox className="h-44 w-full rounded-2xl" />
          <SkeletonBox className="h-48 w-full rounded-2xl" />
        </div>
      ) : previewState === 'offline' ? (
        <ErrorState kind="offline" onAction={() => setPreviewState('default')} />
      ) : !receipt ? (
        <EmptyState
          title="Receipt not found"
          description="We could not find that payment receipt."
          actionLabel={m.nav.backToBill}
          actionHref={`/b/${encodeURIComponent(billSlug)}`}
        />
      ) : (
        <div className="space-y-4">
          <section className="rounded-[16px] border border-[#E5DDD0] bg-white p-5 text-center shadow-[0_2px_10px_-2px_rgba(27,36,51,0.06)]">
            {/* Big check mark or status indicator */}
            <div className="flex justify-center">
              {effectiveStatus === 'completed' ? (
                <div className="flex h-16 w-16 items-center justify-center rounded-full bg-[#2E8B57] text-white shadow-[0_6px_18px_-4px_rgba(46,139,87,0.45)]">
                  <Check className="h-8 w-8" strokeWidth={2.75} aria-hidden="true" />
                </div>
              ) : effectiveStatus === 'failed' ? (
                <div className="flex h-16 w-16 items-center justify-center rounded-full bg-[#C8553D] text-white">
                  <AlertCircle className="h-8 w-8" aria-hidden="true" />
                </div>
              ) : (
                <div className="flex h-16 w-16 items-center justify-center rounded-full bg-[#FDF3E2] text-[#7A4E0D]">
                  <Clock className="h-8 w-8" aria-hidden="true" />
                </div>
              )}
            </div>

            <h1 className="font-heading mt-4 text-2xl font-semibold text-[#1B2433]">
              {effectiveStatus === 'completed'
                ? m.receipt.titlePaid
                : effectiveStatus === 'failed'
                  ? m.receipt.titleFailed
                  : m.receipt.titlePending}
            </h1>

            <p className="tabular-nums mt-2 text-3xl font-bold text-[#0E7C86]">
              {formatCurrencyAmount(receipt.amountPaid, receipt.currency)}
            </p>
            <p className="tabular-nums mt-0.5 text-sm font-medium text-[#5B6472]">
              {receipt.usdcAmount} digital dollars (USDC)
            </p>

            {/* Summary details */}
            <dl className="mt-5 space-y-2.5 rounded-xl bg-[#FAF6EF] p-4 text-left text-sm">
              <div className="flex items-center justify-between gap-2">
                <dt className="text-[#5B6472]">{m.receipt.merchantLabel}</dt>
                <dd className="text-right font-semibold text-[#1B2433]">
                  {receipt.merchantName}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-[#5B6472]">{m.receipt.paidByLabel}</dt>
                <dd className="flex items-center gap-2 font-semibold text-[#1B2433]">
                  <Avatar name={receipt.payerName} color={receipt.payerColor} size="sm" />
                  <span>{receipt.payerName}</span>
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-[#5B6472]">{m.receipt.shareOfBillLabel}</dt>
                <dd className="tabular-nums font-semibold text-[#1B2433]">
                  {formatMessage(m.receipt.shareOfBillValue, {
                    percent: receipt.sharePercent,
                    total: formatCurrencyAmount(receipt.totalAmount, receipt.currency),
                  })}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2 border-t border-[#E5DDD0] pt-2.5">
                <dt className="text-[#5B6472]">{m.receipt.txIdLabel}</dt>
                <dd className="flex items-center gap-2">
                  <span className="font-mono text-xs font-medium text-[#1B2433]">
                    {shortenTxId(receipt.txHash)}
                  </span>
                </dd>
              </div>
            </dl>

            {/* View on Stellar Expert link */}
            <a
              href={receipt.payoutExplorerUrl || receipt.depositExplorerUrl}
              target="_blank"
              rel="noreferrer"
              className="mt-3 inline-flex min-h-[44px] w-full items-center justify-between rounded-[12px] border border-[#D4C9B8] bg-white px-4 py-2.5 text-sm font-semibold text-[#0E7C86] transition-colors hover:bg-[#FAF6EF]"
            >
              <span>{m.receipt.viewOnStellarExpert}</span>
              <ExternalLink className="h-4 w-4 shrink-0" aria-hidden="true" />
            </a>
          </section>

          {effectiveStatus === 'failed' ? (
            <ErrorState
              kind="payment_failed"
              failureReason={
                receipt.errorMessage ||
                'The merchant payout was paused before completion.'
              }
              onAction={() => setPreviewState('default')}
            />
          ) : null}

          {receipt.fystackWithdrawalStatus === 'PENDING_APPROVAL' ? (
            <div className="rounded-[16px] border border-[#ECCD99] bg-[#FDF3E2] p-4 text-xs text-[#7A4E0D]">
              <p className="font-semibold">Awaiting Testnet Sandbox Approval</p>
              <p className="mt-1 leading-relaxed">
                Your Stellar deposit is confirmed. Once approved in the sandbox workspace, this
                receipt updates automatically.
              </p>
            </div>
          ) : null}

          {/* 4-step status stepper */}
          <section className="rounded-[16px] border border-[#E5DDD0] bg-white p-4 shadow-[0_2px_10px_-2px_rgba(27,36,51,0.06)]">
            <StatusStepper
              currentStage={stepperStage}
              failedAtStage={effectiveStatus === 'failed' ? 3 : null}
            />
          </section>

          <div className="space-y-2.5">
            <Button variant="primary" size="lg" fullWidth onClick={handleShareReceipt}>
              <Share2 className="h-4 w-4" aria-hidden="true" />
              <span>{m.receipt.shareReceipt}</span>
            </Button>

            <Link
              href={`/b/${encodeURIComponent(billSlug)}`}
              className={buttonVariants({ variant: 'outline', size: 'lg', fullWidth: true })}
            >
              {m.nav.backToBill}
            </Link>
          </div>
        </div>
      )}
    </AppShell>
  );
}
