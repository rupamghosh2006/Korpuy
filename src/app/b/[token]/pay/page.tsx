import { notFound } from 'next/navigation';

import { PageShell } from '@/components/PageShell';
import { PayShareClient } from '@/components/PayShareClient';
import { getBillByToken } from '@/lib/korpuy-service';

export const dynamic = 'force-dynamic';

export default async function PaySharePage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ paymentId?: string }>;
}) {
  const { token } = await params;
  const query = await searchParams;
  const bill = await getBillByToken(token);
  if (!bill) {
    notFound();
  }

  return (
    <PageShell backHref={`/b/${bill.token}`} backLabel="Bill">
      <PayShareClient bill={bill} initialPaymentId={query.paymentId} />
    </PageShell>
  );
}
