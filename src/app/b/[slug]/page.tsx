import { notFound } from 'next/navigation';

import { BillDetailClient } from '@/components/BillDetailClient';
import { publicBillToViewModel } from '@/lib/bill-adapter';
import { getBillByToken } from '@/lib/korpuy-service';
import { getMockBillBySlug } from '@/lib/mock';

export const dynamic = 'force-dynamic';

export default async function BillPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ pay?: string }>;
}) {
  const { slug } = await params;
  const query = await searchParams;

  const mockBill = getMockBillBySlug(slug);
  if (mockBill) {
    return (
      <BillDetailClient
        initialBill={mockBill}
        slug={slug}
        openPayOnLoad={query.pay === '1'}
      />
    );
  }

  let liveBill = null;
  try {
    liveBill = await getBillByToken(slug);
  } catch {
    liveBill = null;
  }

  if (liveBill) {
    return (
      <BillDetailClient
        initialBill={publicBillToViewModel(liveBill)}
        slug={slug}
        openPayOnLoad={query.pay === '1'}
      />
    );
  }

  // Allow client-created localStorage mock bills to hydrate cleanly on the client
  if (slug.includes('-')) {
    return (
      <BillDetailClient
        initialBill={null}
        slug={slug}
        openPayOnLoad={query.pay === '1'}
      />
    );
  }

  notFound();
}
