import { NextResponse } from 'next/server';

import { handleRouteError } from '@/lib/api-utils';
import { getBillByToken } from '@/lib/korpuy-service';

export const dynamic = 'force-dynamic';

export async function GET(
  _request: Request,
  context: { params: Promise<{ token: string }> },
): Promise<NextResponse> {
  try {
    const { token } = await context.params;
    const bill = await getBillByToken(token);
    if (!bill) {
      return NextResponse.json({ error: 'Bill not found' }, { status: 404 });
    }
    return NextResponse.json(bill);
  } catch (err) {
    return handleRouteError(err);
  }
}
