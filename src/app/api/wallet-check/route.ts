import { NextResponse } from 'next/server';

import { handleRouteError } from '@/lib/api-utils';
import { checkTestnetWalletReadiness } from '@/lib/stellar';

export const dynamic = 'force-dynamic';

export async function GET(request: Request): Promise<NextResponse> {
  try {
    const url = new URL(request.url);
    const address = (url.searchParams.get('address') ?? '').trim();
    const requiredUsdc = url.searchParams.get('requiredUsdc')?.trim() || undefined;
    if (!address) {
      return NextResponse.json({ error: 'address query param is required' }, { status: 400 });
    }

    const readiness = await checkTestnetWalletReadiness({
      address,
      requiredUsdc,
      sourceAsset: 'USDC',
      horizonUrl: process.env.STELLAR_HORIZON_URL,
    });
    return NextResponse.json(readiness);
  } catch (err) {
    return handleRouteError(err);
  }
}
