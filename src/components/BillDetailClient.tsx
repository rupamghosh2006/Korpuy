'use client';

import {
  ArrowRight,
  CheckCircle2,
  Copy,
  FlaskConical,
  MessageCircle,
  QrCode,
  ShieldCheck,
} from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';

import type { GaianRatesTelemetry } from '@/app/api/rates/route';
import { AppShell } from '@/components/AppShell';
import { BridgeProgress } from '@/components/BridgeProgress';
import { Button, buttonVariants } from '@/components/Button';
import { Chip } from '@/components/Chip';
import { EmptyState } from '@/components/EmptyState';
import { ErrorState } from '@/components/ErrorState';
import { MerchantCard } from '@/components/MerchantCard';
import { PaySheet } from '@/components/PaySheet';
import { PayerRow } from '@/components/PayerRow';
import { usePreviewState } from '@/components/PreviewStateContext';
import { BillPageSkeleton } from '@/components/Skeletons';
import { publicBillToViewModel } from '@/lib/bill-adapter';
import { formatMessage, getMessages } from '@/lib/i18n';
import type { PublicBillDetail } from '@/lib/korpuy-service';
import {
  CURRENCY_META,
  createFullyPaidMockBill,
  formatCurrencyAmount,
  type BillViewModel,
} from '@/lib/mock';
import type { ReflectorRatesSnapshot } from '@/lib/reflector';

type QuickPick = 'quarter' | 'half' | 'rest' | 'custom';

export function BillDetailClient({
  initialBill,
  slug,
  openPayOnLoad = false,
}: {
  initialBill: BillViewModel | null;
  slug: string;
  openPayOnLoad?: boolean;
}) {
  const m = getMessages();
  const { previewState, setPreviewState, showToast } = usePreviewState();

  const [bill, setBill] = useState<BillViewModel | null>(initialBill);
  const [selectedPick, setSelectedPick] = useState<QuickPick>('quarter');
  const [sheetOpen, setSheetOpen] = useState(openPayOnLoad);
  const [customSheetAmount, setCustomSheetAmount] = useState<number>(0);
  const [railTelemetry, setRailTelemetry] = useState<{
    gaian?: GaianRatesTelemetry;
    reflector?: ReflectorRatesSnapshot;
    ratesPerUsdc?: Record<string, number>;
  } | null>(null);

  // Fetch live Gaian v2 & Reflector SEP-40 telemetry for live bills
  useEffect(() => {
    if (!bill || bill.source !== 'live') return;
    let cancelled = false;
    fetch('/api/rates', { cache: 'no-store' })
      .then(async (res) => {
        if (!res.ok || cancelled) return;
        const json = (await res.json()) as {
          gaian?: GaianRatesTelemetry;
          reflector?: ReflectorRatesSnapshot;
          ratesPerUsdc?: Record<string, number>;
        };
        if (!cancelled) setRailTelemetry(json);
      })
      .catch(() => {
        // Non-blocking telemetry lookup
      });
    return () => {
      cancelled = true;
    };
  }, [bill?.slug, bill?.source]);

  // Poll live Neon Postgres bills every 4 seconds while open
  useEffect(() => {
    if (!bill || bill.source !== 'live' || bill.status !== 'open') return;
    const timer = setInterval(async () => {
      try {
        const res = await fetch(`/api/bills/${encodeURIComponent(bill.slug)}`, {
          cache: 'no-store',
        });
        if (res.ok) {
          const updated = (await res.json()) as PublicBillDetail;
          setBill(publicBillToViewModel(updated));
        }
      } catch {
        // Ignore transient poll error
      }
    }, 4000);
    return () => clearInterval(timer);
  }, [bill]);

  // Automatically open PaySheet when previewing PaySheet-specific error states
  useEffect(() => {
    if (
      previewState === 'error_quote_expired' ||
      previewState === 'error_insufficient_usdc' ||
      previewState === 'error_kyc_pending' ||
      previewState === 'error_payment_failed'
    ) {
      setSheetOpen(true);
    }
  }, [previewState]);

  const effectiveBill: BillViewModel | null = (() => {
    if (!bill) return null;
    if (previewState === 'empty') {
      return { ...bill, status: 'open', shares: [] };
    }
    if (previewState === 'fully_paid') {
      return createFullyPaidMockBill(bill);
    }
    return bill;
  })();

  const paidTotal = effectiveBill
    ? effectiveBill.shares.reduce((sum, s) => sum + s.amount, 0)
    : 0;
  const remaining = effectiveBill ? Math.max(0, effectiveBill.totalAmount - paidTotal) : 0;
  const isComplete = effectiveBill
    ? effectiveBill.status === 'complete' || remaining <= 0.0001
    : false;

  const meta = effectiveBill ? CURRENCY_META[effectiveBill.currency] : CURRENCY_META.USD;
  const roundAmt = (val: number) =>
    meta.decimals === 0 ? Math.round(val) : Number(val.toFixed(2));

  const quarterAmt = effectiveBill
    ? Math.min(remaining, roundAmt(effectiveBill.totalAmount * 0.25))
    : 0;
  const halfAmt = effectiveBill
    ? Math.min(remaining, roundAmt(effectiveBill.totalAmount * 0.5))
    : 0;
  const restAmt = roundAmt(remaining);

  const selectedAmount =
    selectedPick === 'quarter'
      ? quarterAmt
      : selectedPick === 'half'
        ? halfAmt
        : selectedPick === 'rest'
          ? restAmt
          : customSheetAmount || quarterAmt || restAmt;

  function openPayWithAmount(pick: QuickPick, amount: number) {
    setSelectedPick(pick);
    setCustomSheetAmount(amount);
    setSheetOpen(true);
  }

  const shareUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/b/${slug}` : `/b/${slug}`;

  const whatsAppText = effectiveBill
    ? formatMessage(m.newBill.share.whatsAppMessage, {
        title: effectiveBill.title,
        total: formatCurrencyAmount(effectiveBill.totalAmount, effectiveBill.currency),
        url: shareUrl,
      })
    : '';

  return (
    <AppShell backHref="/bills" backLabel={m.nav.myBills}>
      {previewState === 'loading' ? (
        <BillPageSkeleton />
      ) : previewState === 'offline' ? (
        <ErrorState kind="offline" onAction={() => setPreviewState('default')} />
      ) : !effectiveBill ? (
        <EmptyState
          title="Bill link not found"
          description="This bill link may have been mistyped or created on another database branch."
          actionLabel={m.home.primaryCta}
          actionHref="/new"
        />
      ) : (
        <div className="space-y-4">
          {previewState === 'error_qr_unsupported' ? (
            <ErrorState kind="qr_unsupported" onAction={() => setPreviewState('default')} />
          ) : null}

          {effectiveBill.source === 'mock' ? (
            <div className="flex items-center justify-between gap-2 rounded-[14px] border border-[#ECCD99] bg-[#FDF3E2] px-3.5 py-2.5 text-xs text-[#7A4E0D] dark:border-[#5F441C] dark:bg-[#332512] dark:text-[#F4C16B]">
              <span>Static VND bridge design preview</span>
              <Link
                href="/b/hanoi-vietqr"
                className="inline-flex shrink-0 items-center gap-1 font-bold text-[#0E7C86] underline underline-offset-2 dark:text-[#45BFC9]"
              >
                <span>Open live VietQR bill</span>
                <ArrowRight className="h-3 w-3" aria-hidden="true" />
              </Link>
            </div>
          ) : (
            <div className="space-y-2 rounded-[14px] border border-[#BDE0E4] bg-[#E6F4F5] px-3.5 py-2.5 text-xs text-[#0A5A62] dark:border-[#1F5E66] dark:bg-[#13353D] dark:text-[#6ED6DF]">
              <div className="flex items-center justify-between gap-2 font-semibold">
                <span className="inline-flex items-center gap-1.5">
                  <FlaskConical className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Live on Stellar Testnet + Fystack MPC</span>
                </span>
                <span className="font-mono text-[11px]">
                  {effectiveBill.qrRail?.label ?? `${effectiveBill.currency} / USDC`}
                </span>
              </div>

              {effectiveBill.qrRail?.format === 'emvco' || effectiveBill.currency !== 'USD' ? (
                <div className="flex flex-wrap items-center justify-between gap-1.5 border-t border-[#BDE0E4]/80 pt-2 text-[11px] dark:border-[#1F5E66]">
                  <span className="inline-flex items-center gap-1 font-medium">
                    <QrCode className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>
                      {effectiveBill.qrRail?.label ?? 'Local QR'}{' '}
                      {effectiveBill.qrRail && !effectiveBill.qrRail.hasFixedAmount
                        ? '· Open-amount parsed'
                        : ''}
                    </span>
                  </span>

                  {railTelemetry?.gaian ? (
                    <span
                      className={
                        railTelemetry.gaian.status === 'live'
                          ? 'inline-flex items-center gap-1 rounded-full bg-[#EAF6EE] px-2 py-0.5 font-semibold text-[#1E6B42] dark:bg-[#133324] dark:text-[#7CE0A6]'
                          : 'inline-flex items-center gap-1 rounded-full bg-white/80 px-2 py-0.5 font-semibold text-[#1B2433] dark:bg-[#1A2230] dark:text-[#D5DCE6]'
                      }
                    >
                      <ShieldCheck className="h-3 w-3 shrink-0" aria-hidden="true" />
                      <span>
                        {railTelemetry.gaian.status === 'live'
                          ? `Gaian v2 Live · 1 USDC = ${(
                              railTelemetry.ratesPerUsdc?.[effectiveBill.currency] ??
                              effectiveBill.usdcRate
                            ).toLocaleString('en-US')} ${effectiveBill.currency}`
                          : `Gaian v2 SDK${
                              railTelemetry.gaian.upstreamStatusCode
                                ? ` (Sandbox ${railTelemetry.gaian.upstreamStatusCode})`
                                : ''
                            } · EMVCo + Fystack active`}
                      </span>
                    </span>
                  ) : (
                    <span className="font-mono text-[10px] opacity-80">
                      Checking Gaian v2 &amp; Reflector…
                    </span>
                  )}
                </div>
              ) : null}
            </div>
          )}

          <MerchantCard
            merchantName={effectiveBill.merchantName}
            city={effectiveBill.merchantCity}
            currency={effectiveBill.currency}
            title={effectiveBill.title}
            note={effectiveBill.note}
            verified={effectiveBill.verifiedMerchant}
          />

          {/* Signature BridgeProgress + Amount Left + Quick Picks + Primary CTA */}
          <section className="space-y-4 rounded-[16px] border border-[#E5DDD0] bg-white p-4 shadow-[0_2px_10px_-2px_rgba(27,36,51,0.06)] dark:border-[#2B3648] dark:bg-[#1A2230]">
            <BridgeProgress
              total={effectiveBill.totalAmount}
              shares={effectiveBill.shares}
              currency={effectiveBill.currency}
            />

            <div className="grid grid-cols-2 gap-3 rounded-xl bg-[#FAF6EF] px-3.5 py-3 dark:bg-[#121821]">
              <div>
                <p className="text-xs font-medium text-[#5B6472] dark:text-[#A8B2C1]">
                  {m.bill.amountLeft}
                </p>
                <p className="tabular-nums mt-0.5 text-xl font-bold text-[#0E7C86] dark:text-[#45BFC9]">
                  {formatCurrencyAmount(remaining, effectiveBill.currency)}
                </p>
              </div>
              <div className="text-right">
                <p className="text-xs font-medium text-[#5B6472] dark:text-[#A8B2C1]">
                  {m.bill.totalBill}
                </p>
                <p className="tabular-nums mt-0.5 text-xl font-bold text-[#1B2433] dark:text-[#F3EFE6]">
                  {formatCurrencyAmount(effectiveBill.totalAmount, effectiveBill.currency)}
                </p>
              </div>
            </div>

            {isComplete ? (
              <div className="flex items-start gap-2.5 rounded-xl border border-[#B6DEC6] bg-[#EAF6EE] p-3.5 text-sm font-medium text-[#1E6B42] dark:border-[#255B3F] dark:bg-[#133324] dark:text-[#7CE0A6]">
                <CheckCircle2
                  className="mt-0.5 h-5 w-5 shrink-0 text-[#2E8B57] dark:text-[#6CD49B]"
                  aria-hidden="true"
                />
                <span>{m.bill.fullyPaidBanner}</span>
              </div>
            ) : (
              <>
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-[#5B6472] dark:text-[#A8B2C1]">
                    {m.bill.chooseShare}
                  </p>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    <Chip
                      interactive
                      selected={selectedPick === 'quarter'}
                      onClick={() => openPayWithAmount('quarter', quarterAmt)}
                      className="w-full"
                    >
                      {m.bill.quickPicks.quarter}
                    </Chip>
                    <Chip
                      interactive
                      selected={selectedPick === 'half'}
                      onClick={() => openPayWithAmount('half', halfAmt)}
                      className="w-full"
                    >
                      {m.bill.quickPicks.half}
                    </Chip>
                    <Chip
                      interactive
                      selected={selectedPick === 'rest'}
                      onClick={() => openPayWithAmount('rest', restAmt)}
                      className="w-full"
                    >
                      {m.bill.quickPicks.rest}
                    </Chip>
                    <Chip
                      interactive
                      selected={selectedPick === 'custom'}
                      onClick={() => openPayWithAmount('custom', quarterAmt || restAmt)}
                      className="w-full"
                    >
                      {m.bill.quickPicks.custom}
                    </Chip>
                  </div>
                </div>

                <Button
                  variant="primary"
                  size="lg"
                  fullWidth
                  onClick={() => {
                    setCustomSheetAmount(selectedAmount || quarterAmt || restAmt);
                    setSheetOpen(true);
                  }}
                >
                  {m.bill.payCta}
                </Button>
              </>
            )}

            {/* Quick share actions */}
            <div className="grid grid-cols-2 gap-2 border-t border-[#E5DDD0] pt-3 dark:border-[#2B3648]">
              <Button
                variant="outline"
                size="sm"
                onClick={async () => {
                  await navigator.clipboard.writeText(shareUrl);
                  showToast(m.common.copied);
                }}
              >
                <Copy className="h-4 w-4" aria-hidden="true" />
                <span>{m.common.copy}</span>
              </Button>

              <a
                href={`https://wa.me/?text=${encodeURIComponent(whatsAppText)}`}
                target="_blank"
                rel="noreferrer"
                className={buttonVariants({ variant: 'whatsapp', size: 'sm', fullWidth: true })}
              >
                <MessageCircle className="h-4 w-4" aria-hidden="true" />
                <span>WhatsApp</span>
              </a>
            </div>
          </section>

          {/* List of payers */}
          <section className="rounded-[16px] border border-[#E5DDD0] bg-white p-4 shadow-[0_2px_10px_-2px_rgba(27,36,51,0.06)] dark:border-[#2B3648] dark:bg-[#1A2230]">
            <h2 className="font-heading text-lg font-semibold text-[#1B2433] dark:text-[#F3EFE6]">
              {m.bill.payersHeading}
            </h2>

            {effectiveBill.shares.length === 0 ? (
              <EmptyState
                className="mt-3 border-dashed shadow-none"
                title={m.bill.payersEmptyTitle}
                description={m.bill.payersEmptyBody}
              />
            ) : (
              <ul className="mt-2 divide-y divide-[#EFE8DB] dark:divide-[#2B3648]">
                {effectiveBill.shares.map((share) => (
                  <PayerRow
                    key={share.id}
                    share={share}
                    billSlug={effectiveBill.slug}
                    currency={effectiveBill.currency}
                  />
                ))}
              </ul>
            )}
          </section>

          <PaySheet
            open={sheetOpen}
            onClose={() => setSheetOpen(false)}
            bill={effectiveBill}
            initialAmount={customSheetAmount || quarterAmt || restAmt}
          />
        </div>
      )}
    </AppShell>
  );
}
