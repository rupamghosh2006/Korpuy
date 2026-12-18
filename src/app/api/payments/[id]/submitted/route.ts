import { NextResponse } from 'next/server';
import { z } from 'zod';

import { enforceRateLimit, handleRouteError, parseJsonBody } from '@/lib/api-utils';
import { recordSubmittedPayment } from '@/lib/korpuy-service';

export const dynamic = 'force-dynamic';

const submittedSchema = z
  .object({
    payerAddress: z.string().trim().min(56).max(56),
    txHash: z.string().trim().regex(/^[0-9a-fA-F]{64}$/).optional(),
    signedXdr: z.string().trim().min(10).optional(),
  })
  .refine((v) => Boolean(v.txHash || v.signedXdr), {
    message: 'Either txHash or signedXdr is required',
  });

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  const limited = enforceRateLimit(request, 'POST:/api/payments/submitted', 25);
  if (limited) return limited;

  const parsed = await parseJsonBody(request, submittedSchema);
  if (!parsed.ok) return parsed.response;

  try {
    const { id } = await context.params;
    const receipt = await recordSubmittedPayment({
      paymentId: id,
      payerAddress: parsed.data.payerAddress,
      ...(parsed.data.txHash ? { txHash: parsed.data.txHash } : {}),
      ...(parsed.data.signedXdr ? { signedXdr: parsed.data.signedXdr } : {}),
    });

    if (!receipt) {
      return NextResponse.json({ error: 'Payment not found' }, { status: 404 });
    }
    return NextResponse.json(receipt);
  } catch (err) {
    return handleRouteError(err);
  }
}
