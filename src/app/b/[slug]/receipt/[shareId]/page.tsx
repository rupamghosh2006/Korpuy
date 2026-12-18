import { notFound } from 'next/navigation';

import { ReceiptViewClient } from '@/components/ReceiptViewClient';
import { receiptDetailToViewModel } from '@/lib/bill-adapter';
import { getBillByToken, getPaymentStatusWithSync } from '@/lib/korpuy-service';
import { getMockReceipt } from '@/lib/mock';

export const dynamic = 'force-dynamic';

export default async function ReceiptPage({
  params,
}: {
  params: Promise<{ slug: string; shareId: string }>;
}) {
  const { slug, shareId } = await params;

  const mockReceipt = getMockReceipt(slug, shareId);
  if (mockReceipt) {
    return (
      <ReceiptViewClient
        initialReceipt={mockReceipt}
        billSlug={slug}
        shareId={shareId}
        isLiveBackend={false}
      />
    );
  }

  try {
    const liveReceipt = await getPaymentStatusWithSync(shareId);
    if (liveReceipt) {
      const bill = await getBillByToken(liveReceipt.billToken).catch(() => null);
      const totalAmt = bill ? Number(bill.totalFormatted) : undefined;
      const colorIdx = bill
        ? Math.max(
            0,
            bill.payments
              .slice()
              .reverse()
              .findIndex((p) => p.id === liveReceipt.id),
          )
        : 0;

      return (
        <ReceiptViewClient
          initialReceipt={receiptDetailToViewModel(liveReceipt, totalAmt, colorIdx)}
          billSlug={liveReceipt.billToken}
          shareId={shareId}
          isLiveBackend
        />
      );
    }
  } catch {
    // Fall through to client localStorage check or 404
  }

  if (shareId.startsWith('share-')) {
    return (
      <ReceiptViewClient
        initialReceipt={null}
        billSlug={slug}
        shareId={shareId}
        isLiveBackend={false}
      />
    );
  }

  notFound();
}
