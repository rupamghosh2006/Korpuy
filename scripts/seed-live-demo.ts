import dotenv from 'dotenv';
import { eq } from 'drizzle-orm';

import { getDb, getPool } from '../src/db';
import { bills } from '../src/db/schema';
import { resolveFystackEscrowVault } from '../src/lib/korpuy-service';
import { checkTestnetWalletReadiness } from '../src/lib/stellar';

dotenv.config({ path: '.env.local' });
dotenv.config();

const DEMO_SLUG = 'san-mateo-clinic';
const DEMO_MERCHANT_ADDRESS = 'GB6FRXPUBOCD4TTZWNWOYATPGPDBLPUUKBGQVIVYEEMA65OPSKSDRHTE';

async function main(): Promise<void> {
  const db = getDb();

  const [existing] = await db
    .select({ id: bills.id, token: bills.token, status: bills.status })
    .from(bills)
    .where(eq(bills.token, DEMO_SLUG))
    .limit(1);

  if (existing) {
    console.log(`[Seed] Live demo bill already exists: /b/${existing.token} (status=${existing.status})`);
    return;
  }

  const readiness = await checkTestnetWalletReadiness({
    address: DEMO_MERCHANT_ADDRESS,
    horizonUrl: process.env.STELLAR_HORIZON_URL,
  });

  if (!readiness.accountExists || !readiness.hasUsdcTrustline) {
    throw new Error(
      `Demo merchant ${DEMO_MERCHANT_ADDRESS} is missing Stellar Testnet account or USDC trustline.`,
    );
  }

  const vault = await resolveFystackEscrowVault();

  const [inserted] = await db
    .insert(bills)
    .values({
      token: DEMO_SLUG,
      title: "Aunt Maria's Clinic Visit",
      note: 'Live Stellar Testnet + Fystack MPC custody demo bill. Connect Freighter on Testnet to reserve & settle a share.',
      merchantName: 'San Mateo Community Clinic',
      merchantAddress: DEMO_MERCHANT_ADDRESS,
      fystackWalletId: vault.walletId,
      depositAddress: vault.depositAddress,
      country: 'US',
      currency: 'USD',
      totalMinor: 1200n, // $12.00 USD
      targetShares: 4,
      status: 'open',
    })
    .returning({ id: bills.id, token: bills.token });

  console.log(`[Seed] Created live demo bill: id=${inserted?.id} -> /b/${inserted?.token}`);
  console.log(`[Seed] Fystack escrow vault: ${vault.walletId} (${vault.depositAddress})`);
}

main()
  .catch((err) => {
    console.error('[Seed Failed]', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await getPool().end();
  });
