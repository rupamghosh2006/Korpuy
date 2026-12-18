import Link from 'next/link';
import { notFound } from 'next/navigation';

import { BillViewClient } from '@/components/BillViewClient';
import { PageShell } from '@/components/PageShell';
import { getBillByToken } from '@/lib/korpuy-service';

export const dynamic = 'force-dynamic';

export default async function BillPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const bill = await getBillByToken(token);
  if (!bill) {
    notFound();
  }

  return (
    <PageShell backHref="/new" backLabel="New bill">
      <BillViewClient initialBill={bill} />
      <p className="mt-4 text-center text-xs text-[#6B7A74]">
        Each confirmed share settles directly via Fystack MPC custody.{' '}
        <Link href="/new" className="underline">
          Create another bill
        </Link>
      </p>
    </PageShell>
  );
}
