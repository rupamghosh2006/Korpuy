import { NextResponse } from 'next/server';
import { z } from 'zod';

import { enforceRateLimit, handleRouteError, parseJsonBody } from '@/lib/api-utils';
import { reserveAndBuildPayment } from '@/lib/korpuy-service';

export const dynamic = 'force-dynamic';

const createPaymentSchema = z.object({
  payerName: z.string().trim().min(1, 'Enter your name so the family knows who paid').max(100),
  payerAddress: z.string().trim().min(56, 'Connect your Stellar Testnet wallet').max(56),
  amount: z
    .string()
    .trim()
    .regex(/^\d+(?:\.\d{1,2})?$/, 'Enter a valid share amount with up to 2 decimal places'),
  resumePaymentId: z.string().uuid().optional(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ token: string }> },
): Promise<NextResponse> {
  const limited = enforceRateLimit(request, 'POST:/api/bills/payments', 20);
  if (limited) return limited;

  const parsed = await parseJsonBody(request, createPaymentSchema);
  if (!parsed.ok) return parsed.response;

  try {
    const { token } = await context.params;
    const reserved = await reserveAndBuildPayment({
      billToken: token,
      payerName: parsed.data.payerName,
      payerAddress: parsed.data.payerAddress,
      amountMajor: parsed.data.amount,
      ...(parsed.data.resumePaymentId ? { resumePaymentId: parsed.data.resumePaymentId } : {}),
    });

    return NextResponse.json(reserved, { status: reserved.resumed ? 200 : 201 });
  } catch (err) {
    return handleRouteError(err);
  }
}
