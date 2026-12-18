import { BillsListClient } from '@/components/BillsListClient';
import { publicBillToViewModel } from '@/lib/bill-adapter';
import { listRecentBills } from '@/lib/korpuy-service';
import type { BillViewModel } from '@/lib/mock';

export const dynamic = 'force-dynamic';

export default async function BillsPage() {
  let liveBills: BillViewModel[] = [];
  try {
    const dbBills = await listRecentBills(12);
    liveBills = dbBills.map(publicBillToViewModel);
  } catch {
    // Gracefully fall back to mock bills when DB is unavailable
    liveBills = [];
  }

  return <BillsListClient liveBills={liveBills} />;
}
