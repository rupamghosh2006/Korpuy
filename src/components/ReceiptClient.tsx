'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';

import type { ReceiptDetail } from '@/lib/korpuy-service';

function headlineForStatus(status: ReceiptDetail['status']): {
  badge: string;
  title: string;
  tone: string;
} {
  switch (status) {
    case 'completed':
      return {
        badge: 'Settled',
        title: 'Your share reached the recipient',
        tone: 'bg-[#E6F4EE] text-[#1D4E3E]',
      };
    case 'submitted':
    case 'processing':
      return {
        badge: 'In progress',
        title: 'Confirming custody & recipient payout',
        tone: 'bg-[#FEF3C7] text-[#92400E]',
      };
    case 'failed':
      return {
        badge: 'Action needed',
        title: 'Payout paused or failed',
        tone: 'bg-[#FDF1EE] text-[#8F2D1D]',
      };
    case 'expired':
      return {
        badge: 'Expired',
        title: 'Reservation expired before signing',
        tone: 'bg-[#F3F4F6] text-[#4B5563]',
      };
    default:
      return {
        badge: 'Reserved',
        title: 'Waiting for wallet signature',
        tone: 'bg-[#EEF2F6] text-[#334155]',
      };
  }
}

export function ReceiptClient({ initialReceipt }: { initialReceipt: ReceiptDetail }) {
  const [receipt, setReceipt] = useState<ReceiptDetail>(initialReceipt);

  useEffect(() => {
    if (receipt.status !== 'submitted' && receipt.status !== 'processing') {
      return;
    }

    const timer = setInterval(async () => {
      try {
        const res = await fetch(`/api/payments/${encodeURIComponent(receipt.id)}`, {
          cache: 'no-store',
        });
        if (res.ok) {
          const updated = (await res.json()) as ReceiptDetail;
          setReceipt(updated);
        }
      } catch {
        // Retry silently on transient network error
      }
    }, 3_000);

    return () => clearInterval(timer);
  }, [receipt.id, receipt.status]);

  const head = headlineForStatus(receipt.status);

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-[#E5DDD0] bg-[#FFFDF9] p-5 shadow-xs">
        <span className={`inline-block rounded-full px-3 py-1 text-xs font-semibold ${head.tone}`}>
          {head.badge}
        </span>
        <h1 className="mt-2.5 text-2xl font-bold text-[#1C2421]">{head.title}</h1>
        <p className="mt-1 text-sm text-[#5E6D67]">
          {receipt.billTitle} · {receipt.merchantName}
        </p>

        <dl className="mt-5 space-y-2.5 rounded-xl bg-[#FBF8F3] p-4 text-sm">
          <div className="flex justify-between">
            <dt className="text-[#5E6D67]">Paid by</dt>
            <dd className="font-semibold text-[#1C2421]">{receipt.payerName}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-[#5E6D67]">Share amount</dt>
            <dd className="font-semibold text-[#1C2421]">
              ${receipt.amountFormatted} {receipt.currency}
            </dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-[#5E6D67]">USDC transferred</dt>
            <dd className="font-semibold text-[#1D4E3E]">{receipt.usdcAmount} USDC</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-[#5E6D67]">Stellar memo</dt>
            <dd className="font-mono text-xs text-[#31403B]">{receipt.memo}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-[#5E6D67]">Updated</dt>
            <dd className="text-xs text-[#4C5C56]">
              {new Date(receipt.updatedAt).toLocaleString()}
            </dd>
          </div>
        </dl>

        <div className="mt-4 space-y-2">
          {receipt.depositExplorerUrl ? (
            <a
              href={receipt.depositExplorerUrl}
              target="_blank"
              rel="noreferrer"
              className="flex w-full items-center justify-between rounded-xl border border-[#D8CFC0] bg-white px-4 py-3 text-sm font-medium text-[#1D4E3E] hover:bg-[#F5F0E6]"
            >
              <span>1. Payer deposit on Stellar Testnet</span>
              <span className="font-semibold">stellar.expert →</span>
            </a>
          ) : null}

          {receipt.payoutExplorerUrl ? (
            <a
              href={receipt.payoutExplorerUrl}
              target="_blank"
              rel="noreferrer"
              className="flex w-full items-center justify-between rounded-xl border border-[#CFE2D9] bg-[#EEF5F2] px-4 py-3 text-sm font-medium text-[#1D4E3E] hover:bg-[#E1EFE9]"
            >
              <span>2. Fystack MPC payout to recipient</span>
              <span className="font-semibold">stellar.expert →</span>
            </a>
          ) : null}
        </div>

        {receipt.fystackWithdrawalStatus === 'PENDING_APPROVAL' ? (
          <div className="mt-4 rounded-xl border border-[#E5B887] bg-[#FFF4E5] p-3.5 text-xs text-[#8A4B08]">
            <p className="font-semibold">Awaiting Fystack Workspace Approval</p>
            <p className="mt-1">
              Deposit confirmed on Stellar Testnet. Approve Fystack withdrawal{' '}
              <span className="font-mono">{receipt.orderId}</span> in{' '}
              <span className="underline">https://enterprise-sandbox.fystack.io/</span> (Approvals →
              Withdrawals) and this receipt updates automatically.
            </p>
          </div>
        ) : null}

        {receipt.errorMessage ? (
          <div className="mt-4 rounded-xl border border-[#E6B8AF] bg-[#FDF1EE] p-3.5 text-xs text-[#8F2D1D]">
            {receipt.errorMessage}
          </div>
        ) : null}

        <Link
          href={`/b/${receipt.billToken}`}
          className="mt-5 flex w-full items-center justify-center rounded-xl bg-[#1D4E3E] px-5 py-3.5 text-base font-semibold text-white hover:bg-[#163D30]"
        >
          Back to shared bill
        </Link>
      </section>
    </div>
  );
}
