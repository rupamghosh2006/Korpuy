import { sql } from 'drizzle-orm';
import { NextResponse } from 'next/server';

import { getDb } from '@/db';
import { bills, payments } from '@/db/schema';
import { handleRouteError } from '@/lib/api-utils';
import { resolveFystackEscrowVault } from '@/lib/korpuy-service';
import { checkTestnetWalletReadiness } from '@/lib/stellar';

export const dynamic = 'force-dynamic';

export async function GET(): Promise<NextResponse> {
  try {
    const db = getDb();
    const pingRes = await db.execute(sql`SELECT current_database() AS db, current_user AS usr, 1 AS ok`);
    const ping = pingRes.rows[0];
    const [billCountRow] = await db.select({ count: sql<number>`count(*)::int` }).from(bills);
    const [paymentCountRow] = await db.select({ count: sql<number>`count(*)::int` }).from(payments);

    const vault = await resolveFystackEscrowVault();
    const vaultHorizon = await checkTestnetWalletReadiness({
      address: vault.depositAddress,
      horizonUrl: process.env.STELLAR_HORIZON_URL,
    });

    return NextResponse.json({
      ok: true,
      network: 'testnet',
      custody: 'fystack-sandbox',
      postgres: {
        connected: Boolean(ping),
        database: (ping as { db?: string } | undefined)?.db ?? 'neondb',
        branch: process.env.NEON_BRANCH ?? 'production',
        billCount: billCountRow?.count ?? 0,
        paymentCount: paymentCountRow?.count ?? 0,
      },
      vault: {
        walletId: vault.walletId,
        depositAddress: vault.depositAddress,
        hasUsdcTrustline: vaultHorizon.hasUsdcTrustline,
        xlmBalance: vaultHorizon.xlmBalance,
        usdcBalance: vaultHorizon.usdcBalance,
      },
    });
  } catch (err) {
    return handleRouteError(err);
  }
}
