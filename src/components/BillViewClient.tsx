'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';

import type { PublicBillDetail, PublicPaymentItem } from '@/lib/korpuy-service';

function shortAddress(addr: string): string {
  if (addr.length <= 12) return addr;
  return `${addr.slice(0, 6)}...${addr.slice(-6)}`;
}

function statusPill(status: PublicPaymentItem['status']): { label: string; cls: string } {
  switch (status) {
    case 'completed':
      return { label: 'Settled', cls: 'bg-[#E6F4EE] text-[#1D4E3E] border-[#B6DCCB]' };
    case 'submitted':
    case 'processing':
      return { label: 'Settling payout', cls: 'bg-[#FEF3C7] text-[#92400E] border-[#FCD34D]' };
    case 'awaiting_signature':
    case 'reserved':
      return { label: 'Reserved', cls: 'bg-[#EEF2F6] text-[#334155] border-[#CBD5E1]' };
    case 'expired':
      return { label: 'Expired', cls: 'bg-[#F3F4F6] text-[#6B7280] border-[#D1D5DB]' };
    case 'failed':
      return { label: 'Failed', cls: 'bg-[#FDF1EE] text-[#8F2D1D] border-[#E6B8AF]' };
  }
}

export function BillViewClient({ initialBill }: { initialBill: PublicBillDetail }) {
  const [bill, setBill] = useState<PublicBillDetail>(initialBill);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (bill.status !== 'open') return;
    const timer = setInterval(async () => {
      try {
        const res = await fetch(`/api/bills/${encodeURIComponent(bill.token)}`, {
          cache: 'no-store',
        });
        if (res.ok) {
          const updated = (await res.json()) as PublicBillDetail;
          setBill(updated);
        }
      } catch {
        // Keep current snapshot on transient poll errors
      }
    }, 4_000);
    return () => clearInterval(timer);
  }, [bill.status, bill.token]);

  const remainingPositive = BigInt(bill.remainingMinor) > 0n;
  const shareUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/b/${bill.token}` : `/b/${bill.token}`;

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-[#E5DDD0] bg-[#FFFDF9] p-5 shadow-xs">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[#5E6D67]">
              {bill.merchantName}
            </p>
            <h1 className="mt-1 text-2xl font-bold text-[#1C2421]">{bill.title}</h1>
          </div>
          <span
            className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${
              bill.status === 'complete'
                ? 'bg-[#E6F4EE] text-[#1D4E3E]'
                : 'bg-[#F5F0E6] text-[#4C5C56]'
            }`}
          >
            {bill.status === 'complete' ? 'Paid in full' : 'Open'}
          </span>
        </div>

        <p className="mt-1.5 font-mono text-xs text-[#6B7A74]">
          Recipient: {shortAddress(bill.merchantAddress)}
        </p>

        {bill.note ? (
          <p className="mt-3 rounded-xl bg-[#FBF8F3] px-3.5 py-2.5 text-sm text-[#3E514A]">
            {bill.note}
          </p>
        ) : null}

        <div className="mt-5 grid grid-cols-2 gap-3 rounded-xl bg-[#FBF8F3] p-3.5">
          <div>
            <p className="text-xs text-[#5E6D67]">Bill total</p>
            <p className="text-xl font-bold text-[#1C2421]">
              ${bill.totalFormatted} <span className="text-xs font-medium">{bill.currency}</span>
            </p>
          </div>
          <div className="text-right">
            <p className="text-xs text-[#5E6D67]">Amount left</p>
            <p className="text-xl font-bold text-[#1D4E3E]">
              ${bill.remainingFormatted} <span className="text-xs font-medium">{bill.currency}</span>
            </p>
          </div>
        </div>

        <div className="mt-4">
          <div className="h-3 w-full overflow-hidden rounded-full bg-[#EAE3D5]">
            <div className="flex h-full w-full">
              <div
                className="h-full bg-[#1D4E3E] transition-all duration-300"
                style={{ width: `${bill.percentCompleted}%` }}
              />
              <div
                className="h-full bg-[#87B8A5] transition-all duration-300"
                style={{
                  width: `${Math.max(0, bill.percentCommitted - bill.percentCompleted)}%`,
                }}
              />
            </div>
          </div>
          <div className="mt-1.5 flex items-center justify-between text-xs text-[#5E6D67]">
            <span>
              Settled: ${bill.completedFormatted} ({bill.percentCompleted.toFixed(0)}%)
            </span>
            {BigInt(bill.reservedMinor) > 0n ? (
              <span>In flight / reserved: ${bill.reservedFormatted}</span>
            ) : (
              <span>Suggested {bill.targetShares} shares</span>
            )}
          </div>
        </div>

        {remainingPositive && bill.status === 'open' ? (
          <Link
            href={`/b/${bill.token}/pay`}
            className="mt-5 flex w-full items-center justify-center rounded-xl bg-[#1D4E3E] px-5 py-3.5 text-base font-semibold text-white transition hover:bg-[#163D30]"
          >
            Pay a share
          </Link>
        ) : (
          <div className="mt-5 rounded-xl border border-[#CFE2D9] bg-[#EEF5F2] p-3.5 text-center text-sm font-medium text-[#1D4E3E]">
            {bill.status === 'complete'
              ? 'All shares settled to the recipient on Stellar Testnet.'
              : 'All remaining funds are currently reserved or processing.'}
          </div>
        )}

        <button
          type="button"
          onClick={async () => {
            await navigator.clipboard.writeText(shareUrl);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
          }}
          className="mt-2.5 w-full rounded-xl border border-[#D8CFC0] bg-white px-4 py-2.5 text-sm font-medium text-[#3E514A] hover:bg-[#F5F0E6]"
        >
          {copied ? 'Link copied' : 'Copy share link'}
        </button>
      </section>

      <section className="rounded-2xl border border-[#E5DDD0] bg-[#FFFDF9] p-5 shadow-xs">
        <h2 className="text-base font-semibold text-[#1C2421]">Contributions</h2>
        {bill.payments.length === 0 ? (
          <p className="mt-3 text-sm text-[#6B7A74]">
            No shares paid yet. Be the first relative to contribute.
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-[#EFEAE0]">
            {bill.payments.map((p) => {
              const pill = statusPill(p.status);
              return (
                <li key={p.id} className="flex items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-[#1C2421]">{p.payerName}</p>
                    <p className="text-xs text-[#6B7A74]">
                      ${p.amountFormatted} ({p.usdcAmount} USDC)
                    </p>
                    <Link
                      href={`/r/${p.id}`}
                      className="mt-0.5 inline-block text-xs font-medium text-[#1D4E3E] underline"
                    >
                      View receipt →
                    </Link>
                  </div>
                  <span
                    className={`shrink-0 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${pill.cls}`}
                  >
                    {pill.label}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
