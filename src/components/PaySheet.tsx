'use client';

import {
  getAddress,
  getNetworkDetails,
  isConnected,
  requestAccess,
  signTransaction,
} from '@stellar/freighter-api';
import {
  ArrowRight,
  Fingerprint,
  Loader2,
  Lock,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Wallet,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';

import type { GaianRatesTelemetry } from '@/app/api/rates/route';
import { AmountInput } from '@/components/AmountInput';
import { Button, buttonVariants } from '@/components/Button';
import { Chip } from '@/components/Chip';
import { CountdownRing } from '@/components/CountdownRing';
import { ErrorState } from '@/components/ErrorState';
import { usePreviewState } from '@/components/PreviewStateContext';
import { Sheet } from '@/components/Sheet';
import { StatusStepper, type StepperStage } from '@/components/StatusStepper';
import { formatMessage, getMessages } from '@/lib/i18n';
import {
  clearInstantWallet,
  createAndFundInstantTestnetWallet,
  getSavedInstantWalletAddress,
  signWithInstantTestnetWallet,
} from '@/lib/instant-wallet';
import type { ReservePaymentResult } from '@/lib/korpuy-service';
import {
  CURRENCY_META,
  formatCurrencyAmount,
  formatUsdc,
  localToUsdc,
  type BillViewModel,
} from '@/lib/mock';
import type { ReflectorRatesSnapshot } from '@/lib/reflector';
import type { WalletReadiness } from '@/lib/stellar';

const TESTNET_PASSPHRASE = 'Test SDF Network ; September 2015';
const HORIZON_TESTNET_TX_URL = 'https://horizon-testnet.stellar.org/transactions';

type SignerKind = 'freighter' | 'instant';

export interface PaySheetProps {
  open: boolean;
  onClose: () => void;
  bill: BillViewModel;
  initialAmount: number;
}

export function PaySheet({
  open,
  onClose,
  bill,
  initialAmount,
}: PaySheetProps) {
  const m = getMessages();
  const router = useRouter();
  const { previewState, setPreviewState, showToast } = usePreviewState();

  const [payerName, setPayerName] = useState('');
  const [amountText, setAmountText] = useState(String(initialAmount));

  // Signer state (Freighter OR Instant No-Extension Testnet Account)
  const [signerKind, setSignerKind] = useState<SignerKind | null>(null);
  const [walletAddr, setWalletAddr] = useState<string | null>(null);
  const [passkeyProtected, setPasskeyProtected] = useState(false);
  const [creatingInstant, setCreatingInstant] = useState(false);
  const [freighterAvailable, setFreighterAvailable] = useState<boolean>(true);
  const [networkOk, setNetworkOk] = useState<boolean>(true);
  const [networkLabel, setNetworkLabel] = useState<string>('Checking...');
  const [readiness, setReadiness] = useState<WalletReadiness | null>(null);
  const [checkingWallet, setCheckingWallet] = useState<boolean>(false);

  // Live Reflector SEP-40 Oracle & Gaian v2 state
  const [reflectorRates, setReflectorRates] = useState<ReflectorRatesSnapshot | null>(null);
  const [gaianTelemetry, setGaianTelemetry] = useState<GaianRatesTelemetry | null>(null);
  const [liveRatesMap, setLiveRatesMap] = useState<Record<string, number> | null>(null);

  // Active server-side reservation (120s TTL + unsigned XDR)
  const [reservation, setReservation] = useState<ReservePaymentResult | null>(null);
  const [secondsLeft, setSecondsLeft] = useState<number>(120);
  const [submitting, setSubmitting] = useState(false);
  const [stepperStage, setStepperStage] = useState<StepperStage | null>(null);
  const [failedStage, setFailedStage] = useState<number | null>(null);
  const [runtimeError, setRuntimeError] = useState<string | null>(null);

  const paidAlready = bill.shares.reduce((sum, s) => sum + s.amount, 0);
  const remaining = Math.max(0, bill.totalAmount - paidAlready);

  const activeRate = liveRatesMap?.[bill.currency] ?? bill.usdcRate;
  const parsedLocalAmount = Number(amountText.replace(/,/g, '').trim()) || 0;
  const usdcCost = localToUsdc(parsedLocalAmount, activeRate);
  const usdcFormatted = formatUsdc(usdcCost);

  const refreshWalletCheck = useCallback(async (address: string, requiredUsdc?: string) => {
    setCheckingWallet(true);
    try {
      const qs = new URLSearchParams({ address });
      if (requiredUsdc && /^\d+(?:\.\d{1,7})?$/.test(requiredUsdc)) {
        qs.set('requiredUsdc', requiredUsdc);
      }
      const res = await fetch(`/api/wallet-check?${qs.toString()}`, { cache: 'no-store' });
      if (res.ok) {
        const data = (await res.json()) as WalletReadiness;
        setReadiness(data);
      }
    } finally {
      setCheckingWallet(false);
    }
  }, []);

  const connectFreighter = useCallback(
    async (interactive: boolean) => {
      setRuntimeError(null);
      try {
        const conn = await isConnected();
        if (!conn.isConnected) {
          setFreighterAvailable(false);
          if (interactive) {
            setRuntimeError(
              'Freighter extension was not detected. Use "Instant Testnet account" above with no extension.',
            );
          }
          return false;
        }
        setFreighterAvailable(true);

        const addrResult = interactive ? await requestAccess() : await getAddress();
        if (addrResult.error || !addrResult.address) {
          if (interactive) {
            setRuntimeError(addrResult.error?.message || 'Freighter connection was cancelled.');
          }
          return false;
        }

        const net = await getNetworkDetails();
        const isTestnet = net.networkPassphrase === TESTNET_PASSPHRASE;
        setNetworkOk(isTestnet);
        setNetworkLabel(net.network || (isTestnet ? 'TESTNET' : 'Wrong network'));
        setSignerKind('freighter');
        setWalletAddr(addrResult.address);
        setPasskeyProtected(false);

        if (isTestnet) {
          await refreshWalletCheck(addrResult.address, usdcFormatted);
          if (interactive) {
            showToast('Freighter connected on Stellar Testnet', 'info');
          }
        }
        return true;
      } catch (err) {
        if (interactive) {
          setRuntimeError(err instanceof Error ? err.message : 'Could not connect Freighter.');
        }
        return false;
      }
    },
    [refreshWalletCheck, showToast, usdcFormatted],
  );

  async function handleCreateInstantAccount(usePasskey: boolean) {
    setRuntimeError(null);
    setCreatingInstant(true);
    try {
      const created = await createAndFundInstantTestnetWallet({ enablePasskey: usePasskey });
      setSignerKind('instant');
      setWalletAddr(created.address);
      setPasskeyProtected(created.passkeyProtected);
      setNetworkOk(true);
      setNetworkLabel(created.passkeyProtected ? 'TESTNET · PASSKEY' : 'TESTNET · INSTANT');
      if (!payerName.trim()) setPayerName('Demo Relative');
      await refreshWalletCheck(created.address, usdcFormatted);
      showToast('Instant Testnet account funded with 25 USDC');
    } catch (err) {
      setRuntimeError(
        err instanceof Error ? err.message : 'Could not create instant Testnet account.',
      );
    } finally {
      setCreatingInstant(false);
    }
  }

  // Initialize form, fetch live Reflector rates, and auto-restore wallet + active reservation
  useEffect(() => {
    if (!open) return;

    const meta = CURRENCY_META[bill.currency];
    const formatted =
      meta.decimals === 0 ? String(Math.round(initialAmount)) : initialAmount.toFixed(2);
    setAmountText(formatted);
    setSubmitting(false);
    setStepperStage(null);
    setFailedStage(null);
    setRuntimeError(null);

    if (bill.source !== 'live') return;

    // Fetch live Reflector SEP-40 Testnet price feed & Gaian v2 corridor status
    fetch('/api/rates', { cache: 'no-store' })
      .then(async (r) => {
        if (!r.ok) return;
        const json = (await r.json()) as {
          reflector?: ReflectorRatesSnapshot;
          gaian?: GaianRatesTelemetry;
          ratesPerUsdc?: Record<string, number>;
        };
        if (json.reflector) setReflectorRates(json.reflector);
        if (json.gaian) setGaianTelemetry(json.gaian);
        if (json.ratesPerUsdc) setLiveRatesMap(json.ratesPerUsdc);
      })
      .catch(() => {
        // Keep bill fallback rate if rates lookup transiently fails
      });

    // Restore instant wallet first if previously created in this session, else check Freighter
    const savedInstant = getSavedInstantWalletAddress();
    if (savedInstant) {
      setSignerKind('instant');
      setWalletAddr(savedInstant.address);
      setPasskeyProtected(savedInstant.passkeyProtected);
      setNetworkOk(true);
      setNetworkLabel(savedInstant.passkeyProtected ? 'TESTNET · PASSKEY' : 'TESTNET · INSTANT');
      if (!payerName) setPayerName('Demo Relative');
      void refreshWalletCheck(savedInstant.address, usdcFormatted);
    } else {
      void connectFreighter(false);
    }

    const savedPaymentId =
      typeof window !== 'undefined'
        ? sessionStorage.getItem(`korpuy_pay_${bill.slug}`) || undefined
        : undefined;

    if (savedPaymentId) {
      fetch(`/api/payments/${encodeURIComponent(savedPaymentId)}`, { cache: 'no-store' })
        .then(async (r) => {
          if (!r.ok) return;
          const p = (await r.json()) as {
            id: string;
            status: string;
            payerName: string;
            payerAddress: string;
            amountFormatted: string;
          };
          if (p.status === 'submitted' || p.status === 'processing' || p.status === 'completed') {
            onClose();
            router.replace(`/b/${encodeURIComponent(bill.slug)}/receipt/${encodeURIComponent(p.id)}`);
          } else if (p.status === 'awaiting_signature') {
            setPayerName(p.payerName);
            setAmountText(p.amountFormatted);
            const resumeRes = await fetch(
              `/api/bills/${encodeURIComponent(bill.slug)}/payments`,
              {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  payerName: p.payerName,
                  payerAddress: p.payerAddress,
                  amount: p.amountFormatted,
                  resumePaymentId: p.id,
                }),
              },
            );
            if (resumeRes.ok) {
              const resumed = (await resumeRes.json()) as ReservePaymentResult;
              if (resumed.txHash || resumed.status === 'submitted' || resumed.status === 'processing') {
                onClose();
                router.replace(
                  `/b/${encodeURIComponent(bill.slug)}/receipt/${encodeURIComponent(resumed.paymentId)}`,
                );
              } else {
                setReservation(resumed);
              }
            }
          }
        })
        .catch(() => {
          // Ignore resume lookup errors
        });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bill.currency, bill.slug, bill.source, initialAmount, open]);

  // Countdown ring synced to active reservation expiry
  useEffect(() => {
    if (!open || submitting) return;
    if (previewState === 'error_quote_expired') {
      setSecondsLeft(0);
      return;
    }

    if (!reservation) {
      setSecondsLeft(120);
      return;
    }

    const updateTick = () => {
      const diff = Math.max(
        0,
        Math.floor((new Date(reservation.expiresAt).getTime() - Date.now()) / 1000),
      );
      setSecondsLeft(diff);
    };
    updateTick();
    const timer = setInterval(updateTick, 1000);
    return () => clearInterval(timer);
  }, [open, previewState, reservation, submitting]);

  const rateFormatted =
    bill.currency === 'VND' ? activeRate.toLocaleString('en-US') : activeRate.toFixed(2);

  const amountValidationError =
    parsedLocalAmount <= 0
      ? 'Enter an amount above zero.'
      : parsedLocalAmount > remaining + 0.001
        ? `Maximum left on this bill is ${formatCurrencyAmount(remaining, bill.currency)}.`
        : undefined;

  async function handleRealTestnetPay() {
    if (bill.source !== 'live') return;
    if (amountValidationError) return;

    if (!walletAddr || !signerKind) {
      setRuntimeError('Create an instant Testnet account or connect Freighter first.');
      return;
    }
    if (!networkOk) {
      setRuntimeError('Switch Freighter network to Stellar Testnet before paying.');
      return;
    }
    if (payerName.trim().length === 0) {
      setRuntimeError('Enter your name so your family knows who paid.');
      return;
    }

    setRuntimeError(null);
    setFailedStage(null);
    setSubmitting(true);

    try {
      const reserveAmountString =
        CURRENCY_META[bill.currency].decimals === 0
          ? String(Math.round(parsedLocalAmount))
          : parsedLocalAmount.toFixed(2);

      // Step 1: Reserve share in Neon Postgres + Reflector check + unsigned XDR
      let activeReservation = reservation;
      if (!activeReservation || secondsLeft <= 0) {
        setStepperStage(0);
        const reserveRes = await fetch(
          `/api/bills/${encodeURIComponent(bill.slug)}/payments`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              payerName: payerName.trim(),
              payerAddress: walletAddr,
              amount: reserveAmountString,
            }),
          },
        );
        const reserveData = (await reserveRes.json()) as ReservePaymentResult & {
          error?: string;
          readiness?: WalletReadiness;
        };
        if (reserveData.reflector) {
          setReflectorRates(reserveData.reflector);
        }
        if (!reserveRes.ok) {
          if (reserveData.readiness) setReadiness(reserveData.readiness);
          setFailedStage(0);
          throw new Error(reserveData.error || 'Could not reserve share in Neon Postgres.');
        }

        if (
          reserveData.txHash ||
          reserveData.status === 'submitted' ||
          reserveData.status === 'processing'
        ) {
          onClose();
          router.replace(
            `/b/${encodeURIComponent(bill.slug)}/receipt/${encodeURIComponent(reserveData.paymentId)}`,
          );
          return;
        }

        if (!reserveData.unsignedXdr) {
          setFailedStage(0);
          throw new Error('Server did not return an unsigned Stellar XDR.');
        }

        sessionStorage.setItem(`korpuy_pay_${bill.slug}`, reserveData.paymentId);
        setReservation(reserveData);
        activeReservation = reserveData;
      }

      const storageKey = `korpuy_tx_${activeReservation.paymentId}`;
      let txHash = sessionStorage.getItem(storageKey);

      if (!txHash) {
        // Step 2: Sign real XDR (Instant Testnet Account + optional Passkey OR Freighter)
        setStepperStage(1);
        let signedXdr: string;
        if (signerKind === 'instant') {
          signedXdr = await signWithInstantTestnetWallet(activeReservation.unsignedXdr!);
        } else {
          const signed = await signTransaction(activeReservation.unsignedXdr!, {
            networkPassphrase: TESTNET_PASSPHRASE,
            address: walletAddr,
          });
          if (signed.error || !signed.signedTxXdr) {
            setFailedStage(1);
            throw new Error(
              signed.error?.message ||
                'Signature cancelled in Freighter. You have not been charged.',
            );
          }
          signedXdr = signed.signedTxXdr;
        }

        // Step 3: Submit real signed XDR to Stellar Horizon Testnet
        setStepperStage(2);
        const horizonRes = await fetch(HORIZON_TESTNET_TX_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ tx: signedXdr }),
        });
        const horizonJson = (await horizonRes.json()) as {
          hash?: string;
          title?: string;
        };
        if (!horizonRes.ok || !horizonJson.hash) {
          setFailedStage(2);
          throw new Error(
            horizonJson.title || 'Horizon Testnet rejected transaction submission.',
          );
        }
        txHash = horizonJson.hash;
        sessionStorage.setItem(storageKey, txHash);
      }

      // Step 4: Verify deposit on Horizon & trigger Fystack MPC / Gaian merchant payout
      setStepperStage(3);
      const submitRes = await fetch(
        `/api/payments/${encodeURIComponent(activeReservation.paymentId)}/submitted`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            payerAddress: walletAddr,
            txHash,
          }),
        },
      );
      const submitJson = (await submitRes.json()) as { error?: string };
      if (!submitRes.ok) {
        setFailedStage(3);
        throw new Error(submitJson.error || 'Could not record submitted Stellar transaction.');
      }

      sessionStorage.removeItem(`korpuy_pay_${bill.slug}`);
      sessionStorage.removeItem(storageKey);
      setStepperStage(4);
      onClose();
      router.push(
        `/b/${encodeURIComponent(bill.slug)}/receipt/${encodeURIComponent(activeReservation.paymentId)}`,
      );
    } catch (err) {
      setRuntimeError(err instanceof Error ? err.message : 'Payment failed.');
    } finally {
      setSubmitting(false);
    }
  }

  const showQuoteExpired = (Boolean(reservation) && secondsLeft <= 0) || previewState === 'error_quote_expired';
  const showKycPending = previewState === 'error_kyc_pending';
  const showPaymentFailed =
    previewState === 'error_payment_failed' || Boolean(runtimeError && failedStage !== null);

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
        ) : bill.source !== 'live' ? (
          <div className="space-y-4 rounded-[16px] border border-[#ECCD99] bg-[#FDF3E2] p-4 dark:border-[#5F441C] dark:bg-[#332512]">
            <div className="space-y-1.5">
              <h3 className="text-sm font-bold text-[#1B2433] dark:text-[#F3EFE6]">
                {m.paySheet.mockPreviewNotice.title}
              </h3>
              <p className="text-xs leading-relaxed text-[#454E5B] dark:text-[#D5DCE6]">
                {m.paySheet.mockPreviewNotice.description}
              </p>
            </div>
            <div className="space-y-2">
              <Link
                href="/b/hanoi-vietqr"
                onClick={onClose}
                className={buttonVariants({ variant: 'primary', fullWidth: true })}
              >
                <span>Open live Hanoi VietQR bill (VND)</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Link
                href="/b/san-mateo-clinic"
                onClick={onClose}
                className={buttonVariants({ variant: 'outline', fullWidth: true })}
              >
                <span>Open live US Clinic bill (USD)</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
          </div>
        ) : stepperStage !== null && !showPaymentFailed ? (
          <div className="space-y-4 rounded-[16px] border border-[#E5DDD0] bg-white p-5 dark:border-[#2B3648] dark:bg-[#1A2230]">
            <StatusStepper currentStage={stepperStage} failedAtStage={failedStage} />
            <p className="text-center text-xs text-[#5B6472] dark:text-[#A8B2C1]">
              Executing real Stellar Testnet &amp; Fystack MPC settlement…
            </p>
          </div>
        ) : (
          <>
            {/* 1. Zero-Extension Instant Testnet Account OR Freighter */}
            <section className="space-y-3 rounded-[16px] border border-[#E5DDD0] bg-white p-4 dark:border-[#2B3648] dark:bg-[#1A2230]">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2.5">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#E6F4F5] text-[#0E7C86] dark:bg-[#13353D] dark:text-[#45BFC9]">
                    {signerKind === 'instant' && passkeyProtected ? (
                      <Fingerprint className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Wallet className="h-4 w-4" aria-hidden="true" />
                    )}
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-[#1B2433] dark:text-[#F3EFE6]">
                      {walletAddr
                        ? signerKind === 'instant'
                          ? 'Instant Testnet account ready'
                          : 'Freighter Testnet connected'
                        : '1. Choose how to pay (Testnet)'}
                    </h3>
                    <p className="mt-0.5 text-xs leading-relaxed text-[#5B6472] dark:text-[#A8B2C1]">
                      {walletAddr
                        ? 'Your share settles on Stellar Testnet via Fystack MPC custody.'
                        : 'No browser extension? Create a funded 25 USDC Testnet account in one tap.'}
                    </p>
                  </div>
                </div>
                {walletAddr ? (
                  <Chip tone={networkOk ? 'success' : 'error'} className="shrink-0">
                    {networkLabel}
                  </Chip>
                ) : null}
              </div>

              {!walletAddr ? (
                <div className="space-y-2">
                  <Button
                    variant="primary"
                    fullWidth
                    disabled={creatingInstant}
                    onClick={() => handleCreateInstantAccount(true)}
                  >
                    {creatingInstant ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                        <span>Funding via Friendbot &amp; swapping 25 USDC...</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="h-4 w-4" aria-hidden="true" />
                        <span>Create instant Testnet account (25 USDC)</span>
                      </>
                    )}
                  </Button>

                  <Button
                    variant="outline"
                    fullWidth
                    disabled={creatingInstant}
                    onClick={() => connectFreighter(true)}
                  >
                    <Wallet className="h-4 w-4" aria-hidden="true" />
                    <span>
                      {freighterAvailable
                        ? m.paySheet.stepFreighter.connectButton
                        : 'Freighter not detected — use instant account above'}
                    </span>
                  </Button>
                </div>
              ) : (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2 rounded-xl bg-[#FAF6EF] px-3 py-2 text-xs dark:bg-[#121821]">
                    <span className="font-mono text-[#1B2433] dark:text-[#F3EFE6]">
                      {walletAddr.slice(0, 8)}...{walletAddr.slice(-8)}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => refreshWalletCheck(walletAddr, usdcFormatted)}
                        className="inline-flex min-h-[32px] items-center gap-1 font-semibold text-[#0E7C86] hover:underline dark:text-[#45BFC9] cursor-pointer"
                      >
                        <RefreshCw className="h-3 w-3" aria-hidden="true" />
                        <span>{checkingWallet ? 'Checking...' : 'Refresh'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          clearInstantWallet();
                          setSignerKind(null);
                          setWalletAddr(null);
                          setReadiness(null);
                          setReservation(null);
                        }}
                        className="min-h-[32px] text-xs font-medium text-[#5B6472] hover:text-[#1B2433] dark:text-[#A8B2C1] dark:hover:text-[#F3EFE6] cursor-pointer"
                      >
                        Switch
                      </button>
                    </div>
                  </div>

                  {!networkOk ? (
                    <p className="rounded-xl border border-[#EABFB5] bg-[#FCECE8] p-3 text-xs font-medium text-[#A83E28] dark:border-[#6A322B] dark:bg-[#361C19] dark:text-[#F29582]">
                      Freighter is NOT on Stellar Testnet. Open Freighter Settings → Network →
                      select Testnet, then reconnect.
                    </p>
                  ) : readiness ? (
                    <div
                      className={`rounded-xl border p-3 text-xs ${
                        readiness.isReady
                          ? 'border-[#B6DEC6] bg-[#EAF6EE] text-[#1E6B42] dark:border-[#255B3F] dark:bg-[#133324] dark:text-[#7CE0A6]'
                          : 'border-[#ECCD99] bg-[#FDF3E2] text-[#7A4E0D] dark:border-[#5F441C] dark:bg-[#332512] dark:text-[#F4C16B]'
                      }`}
                    >
                      <p className="font-semibold">
                        Testnet account: {Number(readiness.xlmBalance).toFixed(2)} XLM · USDC
                        trustline {readiness.hasUsdcTrustline ? 'ready' : 'missing'} ·{' '}
                        {readiness.usdcBalance} USDC
                      </p>
                      {!readiness.isReady && readiness.fixSteps.length > 0 ? (
                        <ul className="mt-2 list-disc space-y-1 pl-4">
                          {readiness.fixSteps.map((step) => (
                            <li key={step} className="break-all">
                              {step}
                            </li>
                          ))}
                        </ul>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              )}

              <div>
                <label
                  htmlFor="pay-name-live"
                  className="block text-xs font-semibold text-[#1B2433] dark:text-[#F3EFE6]"
                >
                  {m.paySheet.stepEmail.nameLabel}
                </label>
                <input
                  id="pay-name-live"
                  type="text"
                  required
                  value={payerName}
                  onChange={(e) => setPayerName(e.target.value)}
                  placeholder={m.paySheet.stepEmail.namePlaceholder}
                  className="mt-1 min-h-[44px] w-full rounded-[12px] border border-[#D4C9B8] bg-white px-3.5 py-2 text-[15px] text-[#1B2433] focus:border-[#0E7C86] focus:outline-none dark:border-[#3A475E] dark:bg-[#121821] dark:text-[#F3EFE6] dark:focus:border-[#45BFC9]"
                />
              </div>
            </section>

            {/* 2. Custodial settlement security note */}
            <section className="rounded-[16px] border border-[#E5DDD0] bg-white p-4 dark:border-[#2B3648] dark:bg-[#1A2230]">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2.5">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#EAF6EE] text-[#1E6B42] dark:bg-[#133324] dark:text-[#7CE0A6]">
                    <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-[#1B2433] dark:text-[#F3EFE6]">
                      {m.paySheet.stepIdentity.title}
                    </h3>
                    <p className="mt-0.5 text-xs leading-relaxed text-[#5B6472] dark:text-[#A8B2C1]">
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

            {/* Error states */}
            {showKycPending ? (
              <ErrorState
                kind="kyc_pending"
                onAction={() => {
                  if (previewState === 'error_kyc_pending') setPreviewState('default');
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
              <ErrorState
                kind="quote_expired"
                onAction={() => {
                  if (typeof window !== 'undefined') {
                    sessionStorage.removeItem(`korpuy_pay_${bill.slug}`);
                  }
                  setReservation(null);
                  setSecondsLeft(120);
                  if (previewState === 'error_quote_expired') setPreviewState('default');
                }}
              />
            ) : previewState === 'error_insufficient_usdc' ? (
              <ErrorState
                kind="insufficient_usdc"
                neededUsdc={usdcFormatted}
                onAction={() => {
                  if (previewState === 'error_insufficient_usdc') setPreviewState('default');
                  if (walletAddr) void refreshWalletCheck(walletAddr, usdcFormatted);
                }}
              />
            ) : null}

            {/* 3. Amount, Live Reflector SEP-40 Rate Verification, Countdown & Approve */}
            <section className="space-y-3.5 rounded-[16px] border border-[#E5DDD0] bg-white p-4 dark:border-[#2B3648] dark:bg-[#1A2230]">
              <AmountInput
                id="pay-share-amount"
                label={formatMessage(m.paySheet.stepAmount.label, { currency: bill.currency })}
                value={amountText}
                onChange={setAmountText}
                currency={bill.currency}
                disabled={Boolean(reservation && secondsLeft > 0)}
                helperText={formatMessage(m.paySheet.stepAmount.usdcCost, {
                  usdc: reservation ? Number(reservation.usdcAmount).toFixed(2) : usdcFormatted,
                })}
                errorText={amountValidationError}
              />

              <div className="flex items-center justify-between gap-3 rounded-xl bg-[#FAF6EF] p-3 dark:bg-[#121821]">
                <div className="space-y-1 text-xs">
                  <p className="tabular-nums font-medium text-[#1B2433] dark:text-[#F3EFE6]">
                    {formatMessage(m.paySheet.stepAmount.feeLine, { fee: '0.00' })}
                  </p>
                  <p className="tabular-nums text-[#5B6472] dark:text-[#A8B2C1]">
                    {formatMessage(m.paySheet.stepAmount.rateLine, {
                      rate: rateFormatted,
                      currency: bill.currency,
                    })}
                  </p>

                  {reflectorRates ? (
                    <div className="pt-0.5 space-y-0.5">
                      <span
                        className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                          reflectorRates.withinMarketThreshold
                            ? 'bg-[#EAF6EE] text-[#1E6B42] dark:bg-[#133324] dark:text-[#7CE0A6]'
                            : 'bg-[#FCECE8] text-[#A83E28] dark:bg-[#361C19] dark:text-[#F29582]'
                        }`}
                      >
                        Reflector SEP-40: 1 USDC = ${reflectorRates.usdcPriceUsd.toFixed(4)} (
                        {reflectorRates.usdcSpreadPct}% spread
                        {reflectorRates.withinMarketThreshold ? '' : ' — paused > 0.4%'})
                      </span>
                      <p className="font-mono text-[10px] text-[#5B6472] dark:text-[#A8B2C1]">
                        Oracle {reflectorRates.contractId.slice(0, 6)}...
                        {reflectorRates.contractId.slice(-4)} · XLM ${reflectorRates.xlmPriceUsd.toFixed(4)}
                      </p>
                    </div>
                  ) : (
                    <span className="mt-1 inline-flex items-center rounded-full bg-[#EAF6EE] px-2.5 py-0.5 text-[11px] font-semibold text-[#1E6B42] dark:bg-[#133324] dark:text-[#7CE0A6]">
                      {m.paySheet.stepAmount.rateBadge}
                    </span>
                  )}

                  {(bill.qrRail?.format === 'emvco' || bill.currency !== 'USD') && gaianTelemetry ? (
                    <span
                      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                        gaianTelemetry.status === 'live'
                          ? 'bg-[#EAF6EE] text-[#1E6B42] dark:bg-[#133324] dark:text-[#7CE0A6]'
                          : 'bg-[#E6F4F5] text-[#0A5A62] dark:bg-[#13353D] dark:text-[#6ED6DF]'
                      }`}
                    >
                      {gaianTelemetry.status === 'live'
                        ? `Gaian v2 Live · ${bill.qrRail?.label ?? 'Local QR'} FX`
                        : `Gaian v2 · ${bill.qrRail?.label ?? 'EMVCo'} + Fystack Rail${
                            gaianTelemetry.upstreamStatusCode
                              ? ` (Sandbox ${gaianTelemetry.upstreamStatusCode})`
                              : ''
                          }`}
                    </span>
                  ) : null}

                  {reservation ? (
                    <p className="font-mono text-[11px] text-[#0E7C86] dark:text-[#45BFC9]">
                      Vault memo: {reservation.memo}
                    </p>
                  ) : null}
                </div>

                <div className="flex flex-col items-center gap-1">
                  <CountdownRing secondsLeft={secondsLeft} totalSeconds={120} />
                </div>
              </div>

              {runtimeError && failedStage === null ? (
                <p role="alert" className="text-xs font-medium text-[#A83E28] dark:text-[#F29582]">
                  {runtimeError}
                </p>
              ) : null}

              <Button
                variant="primary"
                size="lg"
                fullWidth
                disabled={
                  submitting ||
                  !walletAddr ||
                  !networkOk ||
                  payerName.trim().length === 0 ||
                  Boolean(amountValidationError) ||
                  showQuoteExpired ||
                  showKycPending ||
                  (readiness ? !readiness.isReady : false)
                }
                onClick={handleRealTestnetPay}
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
