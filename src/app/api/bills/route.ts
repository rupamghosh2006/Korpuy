import { NextResponse } from 'next/server';
import { z } from 'zod';

import { enforceRateLimit, handleRouteError, parseJsonBody } from '@/lib/api-utils';
import { createBill } from '@/lib/korpuy-service';

export const dynamic = 'force-dynamic';

const createBillSchema = z.object({
  title: z.string().trim().min(2, 'Enter a short bill title').max(140),
  note: z.string().trim().max(500).optional(),
  qrString: z.string().trim().max(2000).optional(),
  merchantName: z.string().trim().min(2, 'Enter merchant or recipient name').max(140),
  merchantAddress: z.string().trim().min(56, 'Enter valid Stellar G... address').max(56),
  country: z.string().trim().min(2).max(8).default('US'),
  currency: z.enum(['USD', 'VND', 'PHP']).default('USD'),
  totalAmount: z
    .string()
    .trim()
    .regex(/^\d+(?:\.\d{1,2})?$/, 'Enter a valid amount with up to 2 decimal places'),
  targetShares: z.number().int().min(1).max(20).default(2),
});

export async function POST(request: Request): Promise<NextResponse> {
  const limited = enforceRateLimit(request, 'POST:/api/bills', 15);
  if (limited) return limited;

  const parsed = await parseJsonBody(request, createBillSchema);
  if (!parsed.ok) return parsed.response;

  try {
    const created = await createBill({
      title: parsed.data.title,
      ...(parsed.data.note ? { note: parsed.data.note } : {}),
      ...(parsed.data.qrString ? { qrString: parsed.data.qrString } : {}),
      merchantName: parsed.data.merchantName,
      merchantAddress: parsed.data.merchantAddress,
      country: (parsed.data.country ?? 'US').toUpperCase(),
      currency: parsed.data.currency ?? 'USD',
      totalMajor: parsed.data.totalAmount,
      targetShares: parsed.data.targetShares ?? 2,
    });

    return NextResponse.json(
      {
        id: created.id,
        token: created.token,
        billUrl: `/b/${created.token}`,
      },
      { status: 201 },
    );
  } catch (err) {
    return handleRouteError(err);
  }
}
