'use client';

import {
  getAddress,
  getNetworkDetails,
  isConnected,
  requestAccess,
  signTransaction,
} from '@stellar/freighter-api';
import { CheckCircle2, Lock, Mail, ShieldCheck, Wallet } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';

import { AmountInput } from '@/components/AmountInput';
import { Button } from '@/components/Button';
import { Chip } from '@/components/Chip';
import { CountdownRing } from '@/components/CountdownRing';
import { ErrorState } from '@/components/ErrorState';
import { usePreviewState } from '@/components/PreviewStateContext';
import { Sheet } from '@/components/Sheet';
import { StatusStepper, type StepperStage } from '@/components/StatusStepper';
import { formatMessage, getMessages } from '@/lib/i18n';
import type { ReservePaymentResult } from '@/lib/korpuy-service';
import {
  CURRENCY_META,
  appendStoredShareForBill,
  formatCurrencyAmount,
  formatUsdc,
  getPayerColor,
  localToUsdc,
  stellarTestnetTxUrl,
  type BillShare,
  type BillViewModel,
} from '@/lib/mock';
import { cn } from '@/lib/utils';

const TESTNET_PASSPHRASE = 'Test SDF Network ; September 2015';
const HORIZON_TESTNET_TX_URL = 'https://horizon-testnet.stellar.org/transactions';

export interface PaySheetProps {
  open: boolean;
  onClose: () => void;
  bill: BillViewModel;
  initialAmount: number;
  onShareAdded?: (share: BillShare) => void;
}

export function PaySheet({
  open,
  onClose,
  bill,
  initialAmount,
  onShareAdded,
}: PaySheetProps) {
  const m = getMessages();
  const router = useRouter();
  const { previewState, setPreviewState, showToast } = usePreviewState();

  const [email, setEmail] = useState('');
  const [payerName, setPayerName] = useState('');
  const [signedInEmail, setSignedInEmail] = useState<string | null>(null);
  const [kycVerified, setKycVerified] = useState(true);
  const [amountText, setAmountText] = useState(String(initialAmount));
  const [secondsLeft, setSecondsLeft] = useState(120);
  const [submitting, setSubmitting] = useState(false);
  const [stepperStage, setStepperStage] = useState<StepperStage | null>(null);
  const [failedStage, setFailedStage] = useState<number | null>(null);
  const [runtimeError, setRuntimeError] = useState<string | null>(null);
  const [addedFundsNotice, setAddedFundsNotice] = useState(false);

  // Optional Testnet Freighter extension path for live Neon DB bills
  const [useEmailPreviewForLive, setUseEmailPreviewForLive] = useState(false);
  const [freighterAddr, setFreighterAddr] = useState<string | null>(null);

  const paidAlready = bill.shares.reduce((sum, s) => sum + s.amount, 0);
  const remaining = Math.max(0, bill.totalAmount - paidAlready);

  useEffect(() => {
    if (!open) return;
    const meta = CURRENCY_META[bill.currency];
    const formatted =
      meta.decimals === 0 ? String(Math.round(initialAmount)) : initialAmount.toFixed(2);
    setAmountText(formatted);
    setSecondsLeft(120);
    setSubmitting(false);
    setStepperStage(null);
    setFailedStage(null);
    setRuntimeError(null);
    setAddedFundsNotice(false);
  }, [bill.currency, initialAmount, open]);

  // 120-second quote countdown timer while sheet is open
  useEffect(() => {
    if (!open || submitting || stepperStage !== null) return;
    if (previewState === 'error_quote_expired') {
      setSecondsLeft(0);
      return;
    }
    const timer = setInterval(() => {
      setSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [open, previewState, stepperStage, submitting]);

  const parsedLocalAmount = Number(amountText.replace(/,/g, '').trim()) || 0;
  const usdcCost = localToUsdc(parsedLocalAmount, bill.usdcRate);
  const usdcFormatted = formatUsdc(usdcCost);

  const rateFormatted =
    bill.currency === 'VND'
      ? bill.usdcRate.toLocaleString('en-US')
      : bill.usdcRate.toFixed(2);

  const amountValidationError =
    parsedLocalAmount <= 0
      ? 'Enter an amount above zero.'
      : parsedLocalAmount > remaining + 0.001
        ? `Maximum left on this bill is ${formatCurrencyAmount(remaining, bill.currency)}.`
        : undefined;

  const connectFreighterOptional = useCallback(async () => {
    setRuntimeError(null);
    try {
      const conn = await isConnected();
      if (!conn.isConnected) {
        setRuntimeError('Freighter extension was not detected in this browser.');
        return;
      }
      const res = await requestAccess();
      if (res.error || !res.address) {
        setRuntimeError(res.error?.message || 'Account connection was cancelled.');
        return;
      }
      const net = await getNetworkDetails();
      if (net.networkPassphrase !== TESTNET_PASSPHRASE) {
        setRuntimeError('Switch Freighter network to Stellar Testnet to use live signing.');
        return;
      }
      const addr = await getAddress();
      setFreighterAddr(addr.address || res.address);
      showToast('Testnet account connected', 'info');
    } catch (err) {
      setRuntimeError(err instanceof Error ? err.message : 'Could not connect Freighter.');
    }
  }, [showToast]);

  function handleEmailSignIn() {
    const cleanEmail = email.trim() || 'minh@family.com';
    const derivedName =
      payerName.trim() ||
      cleanEmail
        .split('@')[0]!
        .replace(/[._-]+/g, ' ')
        .replace(/\b\w/g, (c) => c.toUpperCase());

    setSignedInEmail(cleanEmail);
    setPayerName(derivedName);
    setKycVerified(previewState !== 'error_kyc_pending');
  }

  function handleRefreshPrice() {
    setSecondsLeft(120);
    setRuntimeError(null);
    if (previewState === 'error_quote_expired') {
      setPreviewState('default');
    }
    showToast('New 2-minute price locked');
  }

  async function handleApproveAndPay() {
    if (amountValidationError) return;
    if (secondsLeft <= 0) return;

    if (showFreighterPrimary && !freighterAddr) {
      setRuntimeError('Connect Freighter (Testnet) above, or choose "Preview with email instead".');
      return;
    }

    setRuntimeError(null);
    setFailedStage(null);
    setSubmitting(true);

    try {
      // Live Neon Postgres + Stellar Testnet payment when bill is live & Freighter connected
      if (bill.source === 'live' && freighterAddr) {
        setStepperStage(0); // Locking the rate
        const res = await fetch(`/api/bills/${encodeURIComponent(bill.slug)}/payments`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            payerName: payerName.trim() || 'Family member',
            payerAddress: freighterAddr,
            amount: parsedLocalAmount.toFixed(2),
          }),
        });
        const reserved = (await res.json()) as ReservePaymentResult & { error?: string };
        if (!res.ok || !reserved.unsignedXdr) {
          setFailedStage(0);
          throw new Error(reserved.error || 'Could not lock this share on Testnet.');
        }

        setStepperStage(1); // Signing
        const signed = await signTransaction(reserved.unsignedXdr, {
          networkPassphrase: TESTNET_PASSPHRASE,
          address: freighterAddr,
        });
        if (signed.error || !signed.signedTxXdr) {
          setFailedStage(1);
          throw new Error(signed.error?.message || 'Approval was cancelled before signing.');
        }

        setStepperStage(2); // Sending on Stellar
        const horizonRes = await fetch(HORIZON_TESTNET_TX_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ tx: signed.signedTxXdr }),
        });
        const horizonJson = (await horizonRes.json()) as { hash?: string; title?: string };
        if (!horizonRes.ok || !horizonJson.hash) {
          setFailedStage(2);
          throw new Error(horizonJson.title || 'Stellar Testnet did not accept the transfer.');
        }

        setStepperStage(3); // Paying the merchant
        const subRes = await fetch(
          `/api/payments/${encodeURIComponent(reserved.paymentId)}/submitted`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              payerAddress: freighterAddr,
              txHash: horizonJson.hash,
            }),
          },
        );
        if (!subRes.ok) {
          setFailedStage(3);
          throw new Error('Transfer sent, but recording the payout receipt failed.');
        }

        setStepperStage(4);
        onClose();
        router.push(`/b/${encodeURIComponent(bill.slug)}/receipt/${encodeURIComponent(reserved.paymentId)}`);
        return;
      }

      // Calm simulated Testnet payment flow (works for VND Hanoi demo & email flow)
      setStepperStage(0);
      await new Promise((r) => setTimeout(r, 240));
      setStepperStage(1);
      await new Promise((r) => setTimeout(r, 240));
      setStepperStage(2);
      await new Promise((r) => setTimeout(r, 240));
      setStepperStage(3);
      await new Promise((r) => setTimeout(r, 240));
      setStepperStage(4);

      const hex = `${Date.now().toString(16)}${Math.random().toString(16).slice(2)}`.padEnd(
        64,
        'a',
      ).slice(0, 64);
      const shareId = `share-${Date.now().toString(36)}`;
      const shareObj: BillShare = {
        id: shareId,
        name: payerName.trim() || 'Family member',
        amount: parsedLocalAmount,
        usdcAmount: usdcFormatted,
        color: getPayerColor(bill.shares.length),
        timeLabel: 'Just now',
        createdAtIso: new Date().toISOString(),
        status: 'completed',
        txHash: hex,
        depositExplorerUrl: stellarTestnetTxUrl(hex),
        memo: `kp_${shareId.slice(-8)}`,
      };

      appendStoredShareForBill(bill.slug, shareObj);
      onShareAdded?.(shareObj);

      await new Promise((r) => setTimeout(r, 180));
      onClose();
      router.push(`/b/${encodeURIComponent(bill.slug)}/receipt/${encodeURIComponent(shareId)}`);
    } catch (err) {
      setRuntimeError(err instanceof Error ? err.message : 'Payment did not complete.');
    } finally {
      setSubmitting(false);
    }
  }

  const showQuoteExpired = secondsLeft <= 0 || previewState === 'error_quote_expired';
  const showInsufficient = previewState === 'error_insufficient_usdc';
  const showKycPending = previewState === 'error_kyc_pending' || !kycVerified;
  const showPaymentFailed =
    previewState === 'error_payment_failed' || Boolean(runtimeError && failedStage !== null);

  const showFreighterPrimary = bill.source === 'live' && !useEmailPreviewForLive;

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={m.paySheet.title}
      subtitle={formatMessage(m.paySheet.subtitle, { merchant: bill.merchantName })}
    >
      <div className="space-y-4">
        {previewState === 'offline' ? (
          <ErrorState kind="offline" onAction={() => setPreviewState('default')} />
        ) : stepperStage !== null && !showPaymentFailed ? (
          <div className="space-y-4 rounded-[16px] border border-[#E5DDD0] bg-white p-5">
            <StatusStepper currentStage={stepperStage} failedAtStage={failedStage} />
            <p className="text-center text-xs text-[#5B6472]">
              Please keep this window open for a moment…
            </p>
          </div>
        ) : (
          <>
            {/* 1. Freighter (for live Stellar + Fystack bills) or calm email sign-in */}
            <section className="rounded-[16px] border border-[#E5DDD0] bg-white p-4">
              {showFreighterPrimary ? (
                <div className="space-y-3">
                  <div className="flex items-start gap-2.5">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#E6F4F5] text-[#0E7C86]">
                      <Wallet className="h-4 w-4" aria-hidden="true" />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-[#1B2433]">
                        {m.paySheet.stepFreighter.title}
                      </h3>
                      <p className="mt-0.5 text-xs leading-relaxed text-[#5B6472]">
                        {m.paySheet.stepFreighter.description}
                      </p>
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="pay-name-live"
                      className="block text-xs font-semibold text-[#1B2433]"
                    >
                      {m.paySheet.stepEmail.nameLabel}
                    </label>
                    <input
                      id="pay-name-live"
                      type="text"
                      value={payerName}
                      onChange={(e) => setPayerName(e.target.value)}
                      placeholder={m.paySheet.stepEmail.namePlaceholder}
                      className="mt-1 min-h-[44px] w-full rounded-[12px] border border-[#D4C9B8] bg-white px-3.5 py-2 text-[15px] text-[#1B2433] focus:border-[#0E7C86] focus:outline-none"
                    />
                  </div>

                  {freighterAddr ? (
                    <div className="flex items-center justify-between gap-2 rounded-xl border border-[#B6DEC6] bg-[#EAF6EE] px-3 py-2.5 text-xs">
                      <span className="font-semibold text-[#1E6B42]">
                        {m.paySheet.stepFreighter.connectedLabel}
                      </span>
                      <span className="font-mono text-[#1B2433]">
                        {freighterAddr.slice(0, 6)}...{freighterAddr.slice(-6)}
                      </span>
                    </div>
                  ) : (
                    <Button variant="primary" fullWidth onClick={connectFreighterOptional}>
                      {m.paySheet.stepFreighter.connectButton}
                    </Button>
                  )}

                  <button
                    type="button"
                    onClick={() => setUseEmailPreviewForLive(true)}
                    className="min-h-[36px] w-full text-center text-xs font-semibold text-[#0E7C86] underline-offset-4 hover:underline cursor-pointer"
                  >
                    {m.paySheet.stepFreighter.fallbackToggle}
                  </button>
                </div>
              ) : !signedInEmail ? (
                <div className="space-y-3">
                  <div className="flex items-start gap-2.5">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#E6F4F5] text-[#0E7C86]">
                      <Mail className="h-4 w-4" aria-hidden="true" />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-[#1B2433]">
                        {m.paySheet.stepEmail.title}
                      </h3>
                      <p className="mt-0.5 text-xs leading-relaxed text-[#5B6472]">
                        {m.paySheet.stepEmail.description}
                      </p>
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="pay-email"
                      className="block text-xs font-semibold text-[#1B2433]"
                    >
                      {m.paySheet.stepEmail.emailLabel}
                    </label>
                    <input
                      id="pay-email"
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder={m.paySheet.stepEmail.emailPlaceholder}
                      className="mt-1 min-h-[44px] w-full rounded-[12px] border border-[#D4C9B8] bg-white px-3.5 py-2 text-[15px] text-[#1B2433] focus:border-[#0E7C86] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="pay-name"
                      className="block text-xs font-semibold text-[#1B2433]"
                    >
                      {m.paySheet.stepEmail.nameLabel}
                    </label>
                    <input
                      id="pay-name"
                      type="text"
                      value={payerName}
                      onChange={(e) => setPayerName(e.target.value)}
                      placeholder={m.paySheet.stepEmail.namePlaceholder}
                      className="mt-1 min-h-[44px] w-full rounded-[12px] border border-[#D4C9B8] bg-white px-3.5 py-2 text-[15px] text-[#1B2433] focus:border-[#0E7C86] focus:outline-none"
                    />
                  </div>

                  <Button variant="primary" fullWidth onClick={handleEmailSignIn}>
                    {m.paySheet.stepEmail.button}
                  </Button>

                  {bill.source === 'live' ? (
                    <button
                      type="button"
                      onClick={() => setUseEmailPreviewForLive(false)}
                      className="min-h-[36px] w-full text-center text-xs font-semibold text-[#0E7C86] underline-offset-4 hover:underline cursor-pointer"
                    >
                      {m.paySheet.stepFreighter.backToFreighter}
                    </button>
                  ) : null}
                </div>
              ) : (
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-[#5B6472]">
                      {formatMessage(m.paySheet.stepEmail.signedInAs, { email: signedInEmail })}
                    </p>
                    <p className="truncate text-sm font-semibold text-[#1B2433]">{payerName}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSignedInEmail(null)}
                    className="min-h-[44px] px-2 text-xs font-semibold text-[#0E7C86] underline-offset-4 hover:underline cursor-pointer"
                  >
                    {m.common.edit}
                  </button>
                </div>
              )}
            </section>

            {/* 2. One-time identity check */}
            <section className="rounded-[16px] border border-[#E5DDD0] bg-white p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2.5">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#EAF6EE] text-[#1E6B42]">
                    <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-[#1B2433]">
                      {m.paySheet.stepIdentity.title}
                    </h3>
                    <p className="mt-0.5 text-xs leading-relaxed text-[#5B6472]">
                      {m.paySheet.stepIdentity.description}
                    </p>
                  </div>
                </div>
                <Chip tone={showKycPending ? 'warning' : 'success'} className="shrink-0">
                  {showKycPending
                    ? m.paySheet.stepIdentity.pendingBadge
                    : m.paySheet.stepIdentity.verifiedBadge}
                </Chip>
              </div>
            </section>

            {/* Previewed or runtime error states */}
            {showKycPending ? (
              <ErrorState
                kind="kyc_pending"
                onAction={() => {
                  setKycVerified(true);
                  if (previewState === 'error_kyc_pending') setPreviewState('default');
                  showToast('Identity check verified');
                }}
              />
            ) : showInsufficient ? (
              <ErrorState
                kind="insufficient_usdc"
                neededUsdc={usdcFormatted}
                onAction={() => {
                  setAddedFundsNotice(true);
                  if (previewState === 'error_insufficient_usdc') setPreviewState('default');
                  showToast('Testnet digital dollars (USDC) added');
                }}
              />
            ) : showPaymentFailed ? (
              <ErrorState
                kind="payment_failed"
                failureReason={
                  runtimeError || 'The network could not confirm the transfer in time.'
                }
                onAction={() => {
                  setRuntimeError(null);
                  setFailedStage(null);
                  setStepperStage(null);
                  if (previewState === 'error_payment_failed') setPreviewState('default');
                }}
              />
            ) : showQuoteExpired ? (
              <ErrorState kind="quote_expired" onAction={handleRefreshPrice} />
            ) : null}

            {addedFundsNotice ? (
              <div className="flex items-center gap-2 rounded-xl border border-[#B6DEC6] bg-[#EAF6EE] px-3.5 py-2.5 text-xs font-semibold text-[#1E6B42]">
                <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Your account now has enough digital dollars (USDC).</span>
              </div>
            ) : null}

            {/* 3. Amount, USDC cost, fee, rate badge, 120s countdown ring, Approve and pay */}
            <section className="space-y-3.5 rounded-[16px] border border-[#E5DDD0] bg-white p-4">
              <AmountInput
                id="pay-share-amount"
                label={formatMessage(m.paySheet.stepAmount.label, { currency: bill.currency })}
                value={amountText}
                onChange={setAmountText}
                currency={bill.currency}
                helperText={formatMessage(m.paySheet.stepAmount.usdcCost, {
                  usdc: usdcFormatted,
                })}
                errorText={amountValidationError}
              />

              <div className="flex items-center justify-between gap-3 rounded-xl bg-[#FAF6EF] p-3">
                <div className="space-y-1 text-xs">
                  <p className="tabular-nums font-medium text-[#1B2433]">
                    {formatMessage(m.paySheet.stepAmount.feeLine, { fee: '0.00' })}
                  </p>
                  <p className="tabular-nums text-[#5B6472]">
                    {formatMessage(m.paySheet.stepAmount.rateLine, {
                      rate: rateFormatted,
                      currency: bill.currency,
                    })}
                  </p>
                  <span className="mt-1 inline-flex items-center rounded-full bg-[#EAF6EE] px-2.5 py-0.5 text-[11px] font-semibold text-[#1E6B42]">
                    {m.paySheet.stepAmount.rateBadge}
                  </span>
                </div>

                <div className="flex flex-col items-center gap-1">
                  <CountdownRing secondsLeft={secondsLeft} totalSeconds={120} />
                </div>
              </div>

              {runtimeError && failedStage === null ? (
                <p role="alert" className="text-xs font-medium text-[#A83E28]">
                  {runtimeError}
                </p>
              ) : null}

              <Button
                variant="primary"
                size="lg"
                fullWidth
                disabled={
                  submitting ||
                  Boolean(amountValidationError) ||
                  showQuoteExpired ||
                  showKycPending ||
                  showInsufficient
                }
                onClick={handleApproveAndPay}
              >
                <Lock className="h-4 w-4" aria-hidden="true" />
                <span>{m.paySheet.stepAmount.approveButton}</span>
              </Button>
            </section>
          </>
        )}
      </div>
    </Sheet>
  );
}
