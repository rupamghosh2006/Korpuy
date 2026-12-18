import { NextResponse } from 'next/server';
import { z } from 'zod';

import { enforceRateLimit, parseJsonBody } from '@/lib/api-utils';
import { loadGaianServerConfig } from '@/lib/env';
import { KorpuyGaianClient } from '@/lib/gaian';
import { parsePaymentQrLocally } from '@/lib/qr-parser';

export const dynamic = 'force-dynamic';

const parseQrSchema = z.object({
  qrString: z.string().trim().min(4, 'Paste or scan a QR code first').max(2000),
});

export async function POST(request: Request): Promise<NextResponse> {
  const limited = enforceRateLimit(request, 'POST:/api/qr/parse', 30);
  if (limited) return limited;

  const parsedBody = await parseJsonBody(request, parseQrSchema);
  if (!parsedBody.ok) return parsedBody.response;

  const local = parsePaymentQrLocally(parsedBody.data.qrString);
  let gaianSource: 'gaian' | 'emvco-fallback' | 'not-emvco' =
    local.format === 'emvco' ? 'emvco-fallback' : 'not-emvco';

  if (
    local.format === 'emvco' &&
    process.env.GAIAN_API_KEY?.trim() &&
    process.env.GAIAN_API_SECRET?.trim()
  ) {
    try {
      const cfg = loadGaianServerConfig(process.env);
      const gaian = new KorpuyGaianClient(cfg);
      const gaianInfo = await gaian.parseQr({
        qrString: local.rawText,
        ...(local.country === 'VN' || local.country === 'PH' ? { country: local.country } : {}),
        ...(process.env.GAIAN_USER_ID?.trim()
          ? { userId: process.env.GAIAN_USER_ID.trim() }
          : {}),
      });

      if (gaianInfo.amount && Number(gaianInfo.amount) > 0) {
        local.hasFixedAmount = true;
        local.fixedAmount = String(gaianInfo.amount);
      }
      if (gaianInfo.beneficiaryName && gaianInfo.beneficiaryName !== 'UNKNOWN') {
        local.merchantName = gaianInfo.beneficiaryName;
      }
      if (gaianInfo.bankName) {
        local.bankName = gaianInfo.bankName;
      }
      gaianSource = 'gaian';
    } catch {
      // Keep deterministic EMVCo result when Gaian Sandbox returns 5xx or is unavailable
      gaianSource = 'emvco-fallback';
    }
  }

  return NextResponse.json({
    ...local,
    verificationSource: gaianSource,
  });
}
