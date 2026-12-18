'use client';

import {
  getAddress,
  getNetworkDetails,
  isConnected,
  requestAccess,
  signTransaction,
} from '@stellar/freighter-api';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';

import type { PublicBillDetail, ReservePaymentResult } from '@/lib/korpuy-service';
import type { WalletReadiness } from '@/lib/stellar';

const TESTNET_PASSPHRASE = 'Test SDF Network ; September 2015';
const HORIZON_TESTNET_TX_URL = 'https://horizon-testnet.stellar.org/transactions';

function centsToDecimalInput(cents: bigint): string {
  const whole = cents / 100n;
  const frac = (cents % 100n).toString().padStart(2, '0');
  return `${whole.toString()}.${frac}`;
}

export function PayShareClient({
  bill,
  initialPaymentId,
}: {
  bill: PublicBillDetail;
  initialPaymentId?: string | undefined;
}) {
  const router = useRouter();
  const [walletAddress, setWalletAddress] = useState<string | null>(null);
  const [networkOk, setNetworkOk] = useState<boolean>(true);
  const [networkLabel, setNetworkLabel] = useState<string>('Checking...');
  const [freighterAvailable, setFreighterAvailable] = useState<boolean>(true);
  const [readiness, setReadiness] = useState<WalletReadiness | null>(null);
  const [checkingWallet, setCheckingWallet] = useState<boolean>(false);

  const defaultAmount = useMemo(() => {
    const remaining = BigInt(bill.remainingMinor);
    const shares = BigInt(Math.max(1, bill.targetShares));
    const suggested = remaining / shares;
    const picked = suggested >= 10n ? suggested : remaining;
    return centsToDecimalInput(picked);
  }, [bill.remainingMinor, bill.targetShares]);

  const [payerName, setPayerName] = useState('');
  const [amountInput, setAmountInput] = useState(defaultAmount);
  const [reservation, setReservation] = useState<ReservePaymentResult | null>(null);
  const [secondsLeft, setSecondsLeft] = useState<number>(0);
  const [busyStep, setBusyStep] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refreshWalletCheck = useCallback(async (address: string, requiredUsdc?: string) => {
    setCheckingWallet(true);
    try {
      const qs = new URLSearchParams({ address });
      if (requiredUsdc && /^\d+(?:\.\d{1,2})?$/.test(requiredUsdc)) {
        qs.set('requiredUsdc', `${requiredUsdc}00000`.slice(0, requiredUsdc.includes('.') ? undefined : requiredUsdc.length));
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
      setError(null);
      try {
        const conn = await isConnected();
        if (!conn.isConnected) {
          setFreighterAvailable(false);
          if (interactive) {
            setError('Freighter extension was not detected. Install Freighter and switch to Testnet.');
          }
          return;
        }
        setFreighterAvailable(true);

        const addrResult = interactive ? await requestAccess() : await getAddress();
        if (addrResult.error || !addrResult.address) {
          if (interactive) {
            setError(addrResult.error?.message || 'Wallet connection was declined.');
          }
          return;
        }

        const net = await getNetworkDetails();
        const isTestnet = net.networkPassphrase === TESTNET_PASSPHRASE;
        setNetworkOk(isTestnet);
        setNetworkLabel(net.network || (isTestnet ? 'TESTNET' : 'Wrong network'));
        setWalletAddress(addrResult.address);

        if (isTestnet) {
          await refreshWalletCheck(addrResult.address, amountInput);
        }
      } catch (err) {
        if (interactive) {
          setError(err instanceof Error ? err.message : 'Failed to connect Freighter.');
        }
      }
    },
    [amountInput, refreshWalletCheck],
  );

  // Restore saved Freighter authorization on mount and resume any active reservation
  useEffect(() => {
    connectFreighter(false);

    const savedPaymentId =
      initialPaymentId ||
      (typeof window !== 'undefined'
        ? sessionStorage.getItem(`korpuy_pay_${bill.token}`) || undefined
        : undefined);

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
            router.replace(`/r/${p.id}`);
          } else if (p.status === 'awaiting_signature') {
            setPayerName(p.payerName);
            setAmountInput(p.amountFormatted);
            // Re-fetch active unsigned XDR safely via reserve endpoint resume
            const resumeRes = await fetch(`/api/bills/${encodeURIComponent(bill.token)}/payments`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                payerName: p.payerName,
                payerAddress: p.payerAddress,
                amount: p.amountFormatted,
                resumePaymentId: p.id,
              }),
            });
            if (resumeRes.ok) {
              const resumed = (await resumeRes.json()) as ReservePaymentResult;
              if (resumed.txHash || resumed.status === 'submitted' || resumed.status === 'processing') {
                router.replace(`/r/${resumed.paymentId}`);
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
  }, [bill.token, connectFreighter, initialPaymentId, router]);

  // Countdown tick for reserved quote / XDR
  useEffect(() => {
    if (!reservation) {
      setSecondsLeft(0);
      return;
    }
    const updateTick = () => {
      const diff = Math.max(0, Math.floor((new Date(reservation.expiresAt).getTime() - Date.now()) / 1000));
      setSecondsLeft(diff);
    };
    updateTick();
    const timer = setInterval(updateTick, 1000);
    return () => clearInterval(timer);
  }, [reservation]);

  async function handleReserveShare() {
    if (!walletAddress) {
      setError('Connect your Freighter Testnet wallet first.');
      return;
    }
    if (!networkOk) {
      setError('Switch Freighter to Stellar Testnet before reserving a share.');
      return;
    }
    setBusyStep('Reserving share & building XDR...');
    setError(null);

    try {
      const res = await fetch(`/api/bills/${encodeURIComponent(bill.token)}/payments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          payerName: payerName.trim(),
          payerAddress: walletAddress,
          amount: amountInput.trim(),
        }),
      });
      const data = (await res.json()) as ReservePaymentResult & {
        error?: string;
        readiness?: WalletReadiness;
      };
      if (!res.ok) {
        if (data.readiness) setReadiness(data.readiness);
        setError(data.error || 'Could not reserve share.');
        return;
      }

      if (data.txHash || data.status === 'submitted' || data.status === 'processing') {
        router.replace(`/r/${data.paymentId}`);
        return;
      }

      sessionStorage.setItem(`korpuy_pay_${bill.token}`, data.paymentId);
      router.replace(`/b/${bill.token}/pay?paymentId=${encodeURIComponent(data.paymentId)}`);
      setReservation(data);
    } catch {
      setError('Network error while reserving your share.');
    } finally {
      setBusyStep(null);
    }
  }

  async function handleApproveAndPay() {
    if (!reservation || !reservation.unsignedXdr || !walletAddress) return;
    if (secondsLeft <= 0) {
      setError('This quote expired before signing. Request a fresh 120s reservation below.');
      setReservation(null);
      return;
    }

    setError(null);
    setBusyStep('Waiting for Freighter approval...');

    try {
      const storageKey = `korpuy_tx_${reservation.paymentId}`;
      let txHash = sessionStorage.getItem(storageKey);

      if (!txHash) {
        const signed = await signTransaction(reservation.unsignedXdr, {
          networkPassphrase: TESTNET_PASSPHRASE,
          address: walletAddress,
        });
        if (signed.error || !signed.signedTxXdr) {
          setError(signed.error?.message || 'Signature cancelled in Freighter. You have not been charged.');
          return;
        }

        setBusyStep('Submitting transaction to Stellar Testnet...');
        const horizonRes = await fetch(HORIZON_TESTNET_TX_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ tx: signed.signedTxXdr }),
        });
        const horizonJson = (await horizonRes.json()) as {
          hash?: string;
          title?: string;
          extras?: { result_codes?: unknown };
        };
        if (!horizonRes.ok || !horizonJson.hash) {
          throw new Error(
            horizonJson.title || 'Horizon Testnet rejected transaction submission.',
          );
        }
        txHash = horizonJson.hash;
        sessionStorage.setItem(storageKey, txHash);
      }

      setBusyStep('Verifying deposit & queuing Fystack payout...');
      const submitRes = await fetch(`/api/payments/${encodeURIComponent(reservation.paymentId)}/submitted`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          payerAddress: walletAddress,
          txHash,
        }),
      });
      const submitJson = (await submitRes.json()) as { id?: string; error?: string };
      if (!submitRes.ok) {
        throw new Error(submitJson.error || 'Could not record submitted transaction.');
      }

      sessionStorage.removeItem(`korpuy_pay_${bill.token}`);
      sessionStorage.removeItem(storageKey);
      router.push(`/r/${reservation.paymentId}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Payment failed.');
    } finally {
      setBusyStep(null);
    }
  }

  const remainingCents = BigInt(bill.remainingMinor);
  const equalShareCents = remainingCents / BigInt(Math.max(1, bill.targetShares));

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-[#E5DDD0] bg-[#FFFDF9] p-4 shadow-xs">
        <p className="text-xs font-semibold uppercase tracking-wider text-[#5E6D67]">
          Paying share for
        </p>
        <h1 className="mt-0.5 text-xl font-bold text-[#1C2421]">{bill.title}</h1>
        <p className="mt-1 text-sm text-[#4C5C56]">
          ${bill.remainingFormatted} {bill.currency} remaining of ${bill.totalFormatted}
        </p>
      </div>

      {/* Step 1: Wallet connection + Testnet setup check */}
      <section className="rounded-2xl border border-[#E5DDD0] bg-[#FFFDF9] p-5 shadow-xs">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-[#1C2421]">1. Connect Freighter (Testnet)</h2>
          {walletAddress ? (
            <span
              className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                networkOk ? 'bg-[#E6F4EE] text-[#1D4E3E]' : 'bg-[#FDF1EE] text-[#8F2D1D]'
              }`}
            >
              {networkLabel}
            </span>
          ) : null}
        </div>

        {!freighterAvailable ? (
          <p className="mt-2.5 text-sm text-[#8F2D1D]">
            Freighter browser extension was not detected. Install Freighter and set its network to
            Stellar Testnet.
          </p>
        ) : !walletAddress ? (
          <button
            type="button"
            onClick={() => connectFreighter(true)}
            className="mt-3 w-full rounded-xl bg-[#1D4E3E] px-4 py-3 text-base font-semibold text-white hover:bg-[#163D30]"
          >
            Connect Freighter wallet
          </button>
        ) : (
          <div className="mt-3 space-y-2.5">
            <div className="flex items-center justify-between rounded-xl bg-[#FBF8F3] px-3 py-2 text-xs">
              <span className="font-mono text-[#31403B]">
                {walletAddress.slice(0, 8)}...{walletAddress.slice(-8)}
              </span>
              <button
                type="button"
                onClick={() => refreshWalletCheck(walletAddress, amountInput)}
                className="font-semibold text-[#1D4E3E] underline"
              >
                {checkingWallet ? 'Checking...' : 'Re-check balance'}
              </button>
            </div>

            {!networkOk ? (
              <p className="rounded-xl border border-[#E6B8AF] bg-[#FDF1EE] p-3 text-xs font-medium text-[#8F2D1D]">
                Freighter is NOT on Stellar Testnet. Open Freighter Settings → Network → select
                Testnet, then click Connect again.
              </p>
            ) : readiness ? (
              <div
                className={`rounded-xl border p-3 text-xs ${
                  readiness.isReady
                    ? 'border-[#CFE2D9] bg-[#EEF5F2] text-[#1D4E3E]'
                    : 'border-[#E5B887] bg-[#FFF4E5] text-[#8A4B08]'
                }`}
              >
                <p className="font-semibold">
                  Testnet check: XLM {Number(readiness.xlmBalance).toFixed(2)} · USDC trustline{' '}
                  {readiness.hasUsdcTrustline ? 'ready' : 'missing'} · USDC {readiness.usdcBalance}
                </p>
                {!readiness.isReady ? (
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
      </section>

      {/* Step 2 / 3: Share form or Active Reservation Confirmation */}
      {!reservation ? (
        <section className="rounded-2xl border border-[#E5DDD0] bg-[#FFFDF9] p-5 shadow-xs">
          <h2 className="text-base font-semibold text-[#1C2421]">2. Choose your share</h2>
          <div className="mt-3 space-y-4">
            <div>
              <label className="block text-sm font-semibold text-[#1C2421]" htmlFor="payerName">
                Your name
              </label>
              <input
                id="payerName"
                required
                placeholder="e.g. Marco (Madrid)"
                value={payerName}
                onChange={(e) => setPayerName(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-[#D8CFC0] bg-white px-3.5 py-2.5 text-base text-[#1C2421] focus:border-[#1D4E3E] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-[#1C2421]" htmlFor="shareAmount">
                Amount to pay (USD / USDC)
              </label>
              <div className="mt-1.5 flex flex-wrap gap-2">
                {equalShareCents >= 10n && equalShareCents < remainingCents ? (
                  <button
                    type="button"
                    onClick={() => setAmountInput(centsToDecimalInput(equalShareCents))}
                    className="rounded-lg border border-[#D8CFC0] bg-[#FBF8F3] px-3 py-1.5 text-xs font-semibold text-[#31403B]"
                  >
                    1/{bill.targetShares} share (${centsToDecimalInput(equalShareCents)})
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => setAmountInput(bill.remainingFormatted)}
                  className="rounded-lg border border-[#D8CFC0] bg-[#FBF8F3] px-3 py-1.5 text-xs font-semibold text-[#31403B]"
                >
                  All remaining (${bill.remainingFormatted})
                </button>
              </div>
              <input
                id="shareAmount"
                inputMode="decimal"
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                className="mt-2 w-full rounded-xl border border-[#D8CFC0] bg-white px-3.5 py-2.5 text-base font-semibold text-[#1C2421] focus:border-[#1D4E3E] focus:outline-none"
              />
              <p className="mt-1.5 text-xs text-[#5E6D67]">
                Testnet rate: 1 USD = 1.0000000 Circle Testnet USDC (Reflector oracle check added in
                Phase 4).
              </p>
            </div>

            {error ? (
              <div className="rounded-xl border border-[#E6B8AF] bg-[#FDF1EE] p-3 text-xs font-medium text-[#8F2D1D]">
                {error}
              </div>
            ) : null}

            <button
              type="button"
              disabled={
                Boolean(busyStep) ||
                !walletAddress ||
                !networkOk ||
                payerName.trim().length === 0 ||
                (readiness ? !readiness.isReady : false)
              }
              onClick={handleReserveShare}
              className="w-full rounded-xl bg-[#1D4E3E] px-5 py-3.5 text-base font-semibold text-white transition hover:bg-[#163D30] disabled:opacity-50"
            >
              {busyStep || 'Reserve share & review transaction'}
            </button>
          </div>
        </section>
      ) : (
        <section className="space-y-4 rounded-2xl border border-[#CFE2D9] bg-[#FFFDF9] p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-[#1C2421]">3. Confirm & sign in Freighter</h2>
            <span
              className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                secondsLeft > 20
                  ? 'bg-[#E6F4EE] text-[#1D4E3E]'
                  : 'bg-[#FFF4E5] text-[#8A4B08]'
              }`}
            >
              {secondsLeft > 0 ? `${secondsLeft}s left` : 'Expired'}
            </span>
          </div>

          <dl className="space-y-2 rounded-xl bg-[#FBF8F3] p-3.5 text-sm">
            <div className="flex justify-between">
              <dt className="text-[#5E6D67]">Share reserved</dt>
              <dd className="font-semibold text-[#1C2421]">${reservation.amountFormatted} USD</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-[#5E6D67]">USDC settlement</dt>
              <dd className="font-semibold text-[#1D4E3E]">{reservation.usdcAmount} USDC</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-[#5E6D67]">Fystack vault memo</dt>
              <dd className="font-mono text-xs text-[#31403B]">{reservation.memo}</dd>
            </div>
          </dl>

          {error ? (
            <div className="rounded-xl border border-[#E6B8AF] bg-[#FDF1EE] p-3 text-xs font-medium text-[#8F2D1D]">
              {error}
            </div>
          ) : null}

          {secondsLeft > 0 ? (
            <button
              type="button"
              disabled={Boolean(busyStep)}
              onClick={handleApproveAndPay}
              className="w-full rounded-xl bg-[#1D4E3E] px-5 py-3.5 text-base font-semibold text-white transition hover:bg-[#163D30] disabled:opacity-60"
            >
              {busyStep || 'Approve & pay with Freighter'}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                sessionStorage.removeItem(`korpuy_pay_${bill.token}`);
                setReservation(null);
                setError(null);
              }}
              className="w-full rounded-xl bg-[#1D4E3E] px-5 py-3.5 text-base font-semibold text-white"
            >
              Quote expired — reserve again
            </button>
          )}
        </section>
      )}
    </div>
  );
}
