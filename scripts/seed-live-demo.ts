import dotenv from 'dotenv';
import { eq } from 'drizzle-orm';

import { getDb, getPool } from '../src/db';
import { bills } from '../src/db/schema';
import { resolveFystackEscrowVault } from '../src/lib/korpuy-service';
import { checkTestnetWalletReadiness } from '../src/lib/stellar';

dotenv.config({ path: '.env.local' });
dotenv.config();

const DEMO_MERCHANT_ADDRESS = 'GB6FRXPUBOCD4TTZWNWOYATPGPDBLPUUKBGQVIVYEEMA65OPSKSDRHTE';
const SAMPLE_VIETQR =
  '00020101021238600010A00000072701300006970407011697040000000000180208QRIBFTTA53037045802VN63047A5B';

const LIVE_SEEDS = [
  {
    token: 'san-mateo-clinic',
    title: "Aunt Maria's Clinic Visit",
    note: 'Live Stellar Testnet + Fystack MPC custody demo bill. Pay with an instant Testnet account or Freighter.',
    merchantName: 'San Mateo Community Clinic',
    country: 'US',
    currency: 'USD',
    totalMinor: 1200n, // $12.00 USD
    targetShares: 4,
    qrString: null,
  },
  {
    token: 'hanoi-vietqr',
    title: "Mum's Hanoi Clinic Bill (VietQR)",
    note: 'Live VND bill backed by EMVCo VietQR, Reflector SEP-40 price verification, and Fystack + Gaian Testnet rails.',
    merchantName: 'Hanoi Family Clinic',
    country: 'VN',
    currency: 'VND',
    totalMinor: 250000n, // 250,000 VND (~9.84 USDC)
    targetShares: 4,
    qrString: SAMPLE_VIETQR,
  },
] as const;

async function main(): Promise<void> {
  const db = getDb();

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

  for (const seed of LIVE_SEEDS) {
    const [existing] = await db
      .select({ id: bills.id, token: bills.token, status: bills.status })
      .from(bills)
      .where(eq(bills.token, seed.token))
      .limit(1);

    if (existing) {
      console.log(
        `[Seed] Live demo bill already exists: /b/${existing.token} (status=${existing.status})`,
      );
      continue;
    }

    const [inserted] = await db
      .insert(bills)
      .values({
        token: seed.token,
        title: seed.title,
        note: seed.note,
        qrString: seed.qrString,
        merchantName: seed.merchantName,
        merchantAddress: DEMO_MERCHANT_ADDRESS,
        fystackWalletId: vault.walletId,
        depositAddress: vault.depositAddress,
        country: seed.country,
        currency: seed.currency,
        totalMinor: seed.totalMinor,
        targetShares: seed.targetShares,
        status: 'open',
      })
      .returning({ id: bills.id, token: bills.token });

    console.log(`[Seed] Created live demo bill: id=${inserted?.id} -> /b/${inserted?.token}`);
  }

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
