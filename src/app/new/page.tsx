'use client';

import Link from 'next/link';
import { useCallback, useState, type FormEvent } from 'react';

import { PageShell } from '@/components/PageShell';
import { QrScannerCard, type ParsedQrResult } from '@/components/QrScannerCard';

const VERIFIED_DEMO_MERCHANT = 'GB6FRXPUBOCD4TTZWNWOYATPGPDBLPUUKBGQVIVYEEMA65OPSKSDRHTE';
const SHARE_OPTIONS = [1, 2, 3, 4, 6];

export default function CreateBillPage() {
  const [title, setTitle] = useState('');
  const [merchantName, setMerchantName] = useState('');
  const [merchantAddress, setMerchantAddress] = useState('');
  const [totalAmount, setTotalAmount] = useState('3.00');
  const [targetShares, setTargetShares] = useState(2);
  const [note, setNote] = useState('');
  const [qrString, setQrString] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [readinessSteps, setReadinessSteps] = useState<string[]>([]);
  const [createdToken, setCreatedToken] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const handleQrDecoded = useCallback((parsed: ParsedQrResult) => {
    setQrString(parsed.rawText);
    if (parsed.stellarAddress) setMerchantAddress(parsed.stellarAddress);
    if (parsed.suggestedAmount) setTotalAmount(parsed.suggestedAmount);
    if (parsed.memoNote) setNote((prev) => prev || parsed.memoNote || '');
  }, []);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setReadinessSteps([]);

    try {
      const res = await fetch('/api/bills', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title,
          merchantName,
          merchantAddress: merchantAddress.trim(),
          totalAmount: totalAmount.trim(),
          targetShares,
          note: note.trim() || undefined,
          qrString: qrString.trim() || undefined,
          currency: 'USD',
          country: 'US',
        }),
      });
      const json = (await res.json()) as {
        token?: string;
        error?: string;
        readiness?: { fixSteps?: string[] };
      };
      if (!res.ok || !json.token) {
        setError(json.error || 'Could not create bill.');
        if (json.readiness?.fixSteps?.length) {
          setReadinessSteps(json.readiness.fixSteps);
        }
        return;
      }
      setCreatedToken(json.token);
    } catch {
      setError('Network error creating bill. Check your connection and try again.');
    } finally {
      setSubmitting(false);
    }
  }

  const shareUrl =
    typeof window !== 'undefined' && createdToken
      ? `${window.location.origin}/b/${createdToken}`
      : createdToken
        ? `/b/${createdToken}`
        : '';

  if (createdToken) {
    return (
      <PageShell backHref="/" backLabel="Home">
        <div className="space-y-5 rounded-2xl border border-[#CFE2D9] bg-[#FFFDF9] p-5 shadow-xs">
          <div className="space-y-1.5">
            <span className="inline-block rounded-full bg-[#E6F4EE] px-2.5 py-0.5 text-xs font-semibold text-[#1D4E3E]">
              Bill link ready
            </span>
            <h1 className="text-2xl font-bold text-[#1C2421]">Share this link with family</h1>
            <p className="text-sm text-[#5E6D67]">
              Anyone with this link can view progress and pay a share on Stellar Testnet.
            </p>
          </div>

          <div className="rounded-xl border border-[#E5DDD0] bg-[#FBF8F3] p-3 text-sm break-all text-[#31403B]">
            {shareUrl}
          </div>

          <div className="space-y-2.5">
            <button
              type="button"
              onClick={async () => {
                await navigator.clipboard.writeText(shareUrl);
                setCopied(true);
                setTimeout(() => setCopied(false), 2000);
              }}
              className="w-full rounded-xl border border-[#1D4E3E]/30 bg-[#EEF5F2] px-4 py-3 text-sm font-semibold text-[#1D4E3E] hover:bg-[#E1EFE9]"
            >
              {copied ? 'Copied link' : 'Copy share link'}
            </button>
            <Link
              href={`/b/${createdToken}`}
              className="flex w-full items-center justify-center rounded-xl bg-[#1D4E3E] px-4 py-3.5 text-base font-semibold text-white hover:bg-[#163D30]"
            >
              Open bill page
            </Link>
          </div>
        </div>
      </PageShell>
    );
  }

  return (
    <PageShell backHref="/" backLabel="Home">
      <div className="space-y-5">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold text-[#1C2421]">Create a shared bill</h1>
          <p className="text-sm text-[#5E6D67]">
            No wallet or login required. Set who gets paid and split it into shares.
          </p>
        </div>

        <QrScannerCard onDecoded={handleQrDecoded} />

        <form
          onSubmit={handleSubmit}
          className="space-y-4 rounded-2xl border border-[#E5DDD0] bg-[#FFFDF9] p-5 shadow-xs"
        >
          <div>
            <label className="block text-sm font-semibold text-[#1C2421]" htmlFor="title">
              Bill title
            </label>
            <input
              id="title"
              required
              minLength={2}
              maxLength={140}
              placeholder="e.g. Semester Tuition — Spring Term"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-[#D8CFC0] bg-white px-3.5 py-2.5 text-base text-[#1C2421] focus:border-[#1D4E3E] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-sm font-semibold text-[#1C2421]" htmlFor="merchantName">
              Merchant or recipient name
            </label>
            <input
              id="merchantName"
              required
              minLength={2}
              maxLength={140}
              placeholder="e.g. St. Mary Community Clinic"
              value={merchantName}
              onChange={(e) => setMerchantName(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-[#D8CFC0] bg-white px-3.5 py-2.5 text-base text-[#1C2421] focus:border-[#1D4E3E] focus:outline-none"
            />
          </div>

          <div>
            <div className="flex items-center justify-between gap-2">
              <label className="block text-sm font-semibold text-[#1C2421]" htmlFor="merchantAddress">
                Recipient Stellar Testnet address
              </label>
              <button
                type="button"
                onClick={() => {
                  setMerchantAddress(VERIFIED_DEMO_MERCHANT);
                  if (!merchantName) setMerchantName('San Mateo Clinic (Testnet Demo)');
                  if (!title) setTitle('Family Medical Invoice');
                }}
                className="text-xs font-semibold text-[#1D4E3E] underline hover:opacity-80"
              >
                Use Testnet demo recipient
              </button>
            </div>
            <input
              id="merchantAddress"
              required
              minLength={56}
              maxLength={56}
              placeholder="G..."
              value={merchantAddress}
              onChange={(e) => setMerchantAddress(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-[#D8CFC0] bg-white px-3.5 py-2.5 font-mono text-sm text-[#1C2421] focus:border-[#1D4E3E] focus:outline-none"
            />
            <p className="mt-1 text-xs text-[#6B7A74]">
              Recipient must hold Circle Testnet USDC trustline on Stellar Testnet.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-semibold text-[#1C2421]" htmlFor="totalAmount">
                Total (USD / USDC)
              </label>
              <input
                id="totalAmount"
                required
                inputMode="decimal"
                placeholder="10.00"
                value={totalAmount}
                onChange={(e) => setTotalAmount(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-[#D8CFC0] bg-white px-3.5 py-2.5 text-base font-semibold text-[#1C2421] focus:border-[#1D4E3E] focus:outline-none"
              />
            </div>

            <div>
              <span className="block text-sm font-semibold text-[#1C2421]">Suggested shares</span>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {SHARE_OPTIONS.map((count) => (
                  <button
                    key={count}
                    type="button"
                    onClick={() => setTargetShares(count)}
                    className={`rounded-lg px-2.5 py-2 text-sm font-semibold transition ${
                      targetShares === count
                        ? 'bg-[#1D4E3E] text-white'
                        : 'border border-[#D8CFC0] bg-white text-[#3E514A] hover:bg-[#F5F0E6]'
                    }`}
                  >
                    {count}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div>
            <label className="block text-sm font-semibold text-[#1C2421]" htmlFor="note">
              Optional note for family
            </label>
            <textarea
              id="note"
              rows={2}
              maxLength={500}
              placeholder="Invoice #204, due Friday"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-[#D8CFC0] bg-white px-3.5 py-2 text-base text-[#1C2421] focus:border-[#1D4E3E] focus:outline-none"
            />
          </div>

          {error ? (
            <div className="rounded-xl border border-[#E6B8AF] bg-[#FDF1EE] p-3.5 text-sm text-[#8F2D1D]">
              <p className="font-semibold">{error}</p>
              {readinessSteps.length > 0 ? (
                <ul className="mt-2 list-disc space-y-1 pl-4 text-xs">
                  {readinessSteps.map((step) => (
                    <li key={step}>{step}</li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-xl bg-[#1D4E3E] px-5 py-3.5 text-base font-semibold text-white transition hover:bg-[#163D30] disabled:opacity-60"
          >
            {submitting ? 'Creating shared bill...' : 'Create shared bill link'}
          </button>
        </form>
      </div>
    </PageShell>
  );
}
