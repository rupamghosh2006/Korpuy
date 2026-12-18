import { notFound } from 'next/navigation';

import { PageShell } from '@/components/PageShell';
import { ReceiptClient } from '@/components/ReceiptClient';
import { getPaymentStatusWithSync } from '@/lib/korpuy-service';

export const dynamic = 'force-dynamic';

export default async function ReceiptPage({
  params,
}: {
  params: Promise<{ paymentId: string }>;
}) {
  const { paymentId } = await params;
  const receipt = await getPaymentStatusWithSync(paymentId);
  if (!receipt) {
    notFound();
  }

  return (
    <PageShell backHref={`/b/${receipt.billToken}`} backLabel="Bill">
      <ReceiptClient initialReceipt={receipt} />
    </PageShell>
  );
}
