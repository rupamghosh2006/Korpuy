import { NextResponse } from 'next/server';

import { loadGaianServerConfig } from '@/lib/env';
import { KorpuyGaianClient } from '@/lib/gaian';
import { CURRENCY_META } from '@/lib/mock';
import { getReflectorTestnetRates } from '@/lib/reflector';

export const dynamic = 'force-dynamic';

export async function GET(): Promise<NextResponse> {
  const reflector = await getReflectorTestnetRates();

  let gaianStatus: 'live' | 'fallback' | 'unconfigured' = 'unconfigured';
  const localRates: Record<'USD' | 'VND' | 'PHP' | 'TRY', number> = {
    USD: 1,
    VND: CURRENCY_META.VND.defaultRatePerUsdc,
    PHP: CURRENCY_META.PHP.defaultRatePerUsdc,
    TRY: CURRENCY_META.TRY.defaultRatePerUsdc,
  };

  if (process.env.GAIAN_API_KEY?.trim() && process.env.GAIAN_API_SECRET?.trim()) {
    try {
      const cfg = loadGaianServerConfig(process.env);
      const gaian = new KorpuyGaianClient(cfg);
      const data = await gaian.getExchangeRates();
      for (const entry of data.rates) {
        const cur = entry.fiatCurrency.toUpperCase();
        const val = Number(entry.exchangeRate);
        if ((cur === 'VND' || cur === 'PHP' || cur === 'TRY') && Number.isFinite(val) && val > 0) {
          localRates[cur] = val;
        }
      }
      gaianStatus = 'live';
    } catch {
      gaianStatus = 'fallback';
    }
  }

  return NextResponse.json({
    reflector,
    gaianStatus,
    ratesPerUsdc: localRates,
  });
}
