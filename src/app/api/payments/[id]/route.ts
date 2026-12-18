import { NextResponse } from 'next/server';

import { handleRouteError } from '@/lib/api-utils';
import { getPaymentStatusWithSync } from '@/lib/korpuy-service';

export const dynamic = 'force-dynamic';

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  try {
    const { id } = await context.params;
    const receipt = await getPaymentStatusWithSync(id);
    if (!receipt) {
      return NextResponse.json({ error: 'Payment not found' }, { status: 404 });
    }
    return NextResponse.json(receipt);
  } catch (err) {
    return handleRouteError(err);
  }
}
