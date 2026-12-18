import { notFound } from 'next/navigation';

import { ReceiptViewClient } from '@/components/ReceiptViewClient';
import { receiptDetailToViewModel } from '@/lib/bill-adapter';
import { getBillByToken, getPaymentStatusWithSync } from '@/lib/korpuy-service';

export const dynamic = 'force-dynamic';

export default async function LegacyReceiptPage({
  params,
}: {
  params: Promise<{ paymentId: string }>;
}) {
  const { paymentId } = await params;

  const receipt = await getPaymentStatusWithSync(paymentId);
  if (!receipt) {
    notFound();
  }

  const bill = await getBillByToken(receipt.billToken).catch(() => null);
  const totalAmt = bill ? Number(bill.totalFormatted) : undefined;
  const colorIdx = bill
    ? Math.max(
        0,
        bill.payments
          .slice()
          .reverse()
          .findIndex((p) => p.id === receipt.id),
      )
    : 0;

  return (
    <ReceiptViewClient
      initialReceipt={receiptDetailToViewModel(receipt, totalAmt, colorIdx)}
      billSlug={receipt.billToken}
      shareId={receipt.id}
      isLiveBackend
    />
  );
}
