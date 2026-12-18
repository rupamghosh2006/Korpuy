import { NextResponse } from 'next/server';

import { GAIAN_SANDBOX_BASE_URL, loadGaianServerConfig } from '@/lib/env';
import { GaianError, KorpuyGaianClient } from '@/lib/gaian';
import { CURRENCY_META } from '@/lib/mock';
import { getReflectorTestnetRates } from '@/lib/reflector';

export const dynamic = 'force-dynamic';

export interface GaianRatesTelemetry {
  status: 'live' | 'fallback' | 'unconfigured';
  baseUrl: string;
  sdkPackage: '@gaian-network/sdk';
  corridorStatus: string;
  checkedAtIso: string;
  upstreamStatusCode?: number | undefined;
}

export async function GET(): Promise<NextResponse> {
  const reflector = await getReflectorTestnetRates();
  const checkedAtIso = new Date().toISOString();

  let gaianStatus: 'live' | 'fallback' | 'unconfigured' = 'unconfigured';
  let corridorStatus = 'Gaian Sandbox credentials not set';
  let upstreamStatusCode: number | undefined;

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
      corridorStatus = 'Gaian v2 Live FX active';
    } catch (err) {
      gaianStatus = 'fallback';
      if (err instanceof GaianError && err.statusCode) {
        upstreamStatusCode = err.statusCode;
        corridorStatus = `Gaian Sandbox HTTP ${err.statusCode} — EMVCo + Fystack fallback active`;
      } else {
        corridorStatus = 'Gaian Sandbox unreachable — EMVCo + Fystack fallback active';
      }
    }
  }

  const gaian: GaianRatesTelemetry = {
    status: gaianStatus,
    baseUrl: GAIAN_SANDBOX_BASE_URL,
    sdkPackage: '@gaian-network/sdk',
    corridorStatus,
    checkedAtIso,
    ...(upstreamStatusCode !== undefined ? { upstreamStatusCode } : {}),
  };

  return NextResponse.json({
    reflector,
    gaianStatus,
    gaian,
    ratesPerUsdc: localRates,
  });
}
