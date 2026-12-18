import type { PublicBillDetail, ReceiptDetail } from './korpuy-service';
import {
  CURRENCY_META,
  getPayerColor,
  stellarHorizonTestnetTxUrl,
  stellarTestnetTxUrl,
  type BillShare,
  type BillViewModel,
  type ReceiptViewModel,
  type ShareStatus,
  type SupportedCurrency,
} from './mock';

function formatRelativeTime(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(diffMs) || diffMs < 60_000) return 'Just now';
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 60) return `${mins} min${mins === 1 ? '' : 's'} ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`;
  const days = Math.floor(hours / 24);
  return `${days} day${days === 1 ? '' : 's'} ago`;
}

function mapPaymentStatus(status: string): ShareStatus {
  if (status === 'completed') return 'completed';
  if (status === 'submitted' || status === 'processing') return 'processing';
  if (status === 'failed' || status === 'expired') return 'failed';
  return 'pending';
}

export function publicBillToViewModel(bill: PublicBillDetail): BillViewModel {
  const currency = (bill.currency.toUpperCase() as SupportedCurrency) || 'USD';
  const meta = CURRENCY_META[currency] ?? CURRENCY_META.USD;

  // Sort ascending chronologically so payer colors stay stable in order of payment
  const activePayments = [...bill.payments]
    .filter((p) => p.status !== 'failed' && p.status !== 'expired')
    .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());

  const shares: BillShare[] = activePayments.map((p, idx) => {
    const shareStatus = mapPaymentStatus(p.status);
    const txHash = p.payoutTxHash || p.txHash || p.memo;
    return {
      id: p.id,
      name: p.payerName,
      amount: Number(p.amountFormatted),
      usdcAmount: Number(p.usdcAmount).toFixed(2),
      color: getPayerColor(idx),
      timeLabel: formatRelativeTime(p.createdAt),
      createdAtIso: p.createdAt,
      status: shareStatus,
      txHash,
      depositExplorerUrl: p.depositExplorerUrl || stellarTestnetTxUrl(txHash),
      ...(p.payoutExplorerUrl ? { payoutExplorerUrl: p.payoutExplorerUrl } : {}),
      memo: p.memo,
      ...(p.errorMessage ? { errorMessage: p.errorMessage } : {}),
    };
  });

  return {
    slug: bill.token,
    source: 'live',
    title: bill.title,
    merchantName: bill.merchantName,
    merchantCity:
      bill.country === 'VN'
        ? 'Hanoi, Vietnam'
        : bill.country === 'PH'
          ? 'Manila, Philippines'
          : bill.country === 'US'
            ? 'San Mateo, US'
            : bill.country,
    merchantAddress: bill.merchantAddress,
    country: bill.country,
    currency,
    totalAmount: Number(bill.totalFormatted),
    usdcRate: meta.defaultRatePerUsdc,
    ...(bill.note ? { note: bill.note } : {}),
    ...(bill.qrRail ? { qrRail: bill.qrRail } : {}),
    targetShares: bill.targetShares,
    status: bill.status === 'complete' ? 'complete' : 'open',
    verifiedMerchant: true,
    createdAtIso: bill.createdAt,
    shares,
  };
}

export function receiptDetailToViewModel(
  receipt: ReceiptDetail,
  billTotalAmount?: number,
  payerColorIndex = 0,
): ReceiptViewModel {
  const currency = (receipt.currency.toUpperCase() as SupportedCurrency) || 'USD';
  const amountPaid = Number(receipt.amountFormatted);
  const totalAmount = billTotalAmount ?? amountPaid;
  const sharePercent = totalAmount > 0 ? Math.round((amountPaid / totalAmount) * 100) : 100;
  const txHash = receipt.payoutTxHash || receipt.txHash || receipt.memo;

  return {
    shareId: receipt.id,
    billSlug: receipt.billToken,
    billTitle: receipt.billTitle,
    merchantName: receipt.merchantName,
    merchantCity: 'Stellar Testnet',
    currency,
    totalAmount,
    payerName: receipt.payerName,
    payerColor: getPayerColor(payerColorIndex),
    amountPaid,
    usdcAmount: Number(receipt.usdcAmount).toFixed(2),
    sharePercent,
    status: mapPaymentStatus(receipt.status),
    txHash,
    depositExplorerUrl: receipt.depositExplorerUrl || stellarTestnetTxUrl(txHash),
    ...(receipt.txHash ? { depositHorizonUrl: stellarHorizonTestnetTxUrl(receipt.txHash) } : {}),
    ...(receipt.payoutExplorerUrl ? { payoutExplorerUrl: receipt.payoutExplorerUrl } : {}),
    ...(receipt.payoutTxHash
      ? { payoutHorizonUrl: stellarHorizonTestnetTxUrl(receipt.payoutTxHash) }
      : {}),
    memo: receipt.memo,
    updatedAtLabel: formatRelativeTime(receipt.updatedAt),
    ...(receipt.errorMessage ? { errorMessage: receipt.errorMessage } : {}),
    fystackWithdrawalStatus: receipt.fystackWithdrawalStatus,
  };
}
