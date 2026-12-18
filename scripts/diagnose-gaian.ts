import { config as loadDotenv } from 'dotenv';
import { Keypair, StrKey } from '@stellar/stellar-sdk';

import { loadGaianServerConfig } from '../src/lib/env';
import {
  GaianError,
  KorpuyGaianClient,
  MarketApproved,
  MarketNotStarted,
  MarketPending,
} from '../src/lib/gaian';

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function runCheck(label: string, fn: () => Promise<unknown>): Promise<void> {
  console.log(`\n--- ${label} ---`);
  try {
    const res = await fn();
    console.log('OK:', JSON.stringify(res, null, 2));
  } catch (err) {
    if (err instanceof GaianError) {
      console.log(
        `ERR: code=${err.code} status=${String(err.statusCode ?? '?')} message=${err.message}`,
      );
      if (err.details !== undefined) {
        console.log('Details:', JSON.stringify(err.details));
      }
    } else {
      console.log('ERR:', err instanceof Error ? err.message : String(err));
    }
  }
}

async function main(): Promise<void> {
  loadDotenv({ path: '.env.local' });
  loadDotenv();

  const config = loadGaianServerConfig();
  const gaian = new KorpuyGaianClient(config);

  const secretKey = process.env.STELLAR_TESTNET_SECRET_KEY?.trim();
  if (!secretKey || !StrKey.isValidEd25519SecretSeed(secretKey)) {
    throw new Error('STELLAR_TESTNET_SECRET_KEY missing/invalid in .env.local');
  }
  const publicKey = Keypair.fromSecret(secretKey).publicKey();
  console.log(`Wallet: ${publicKey}`);
  console.log(`Gaian:  ${config.gaianBaseUrl}`);

  await runCheck('1. GET /api/v2/exchange-rate', () => gaian.getExchangeRates());

  let userId = process.env.GAIAN_USER_ID?.trim() || undefined;
  await runCheck('2. Resolve or create sandbox Gaian user', async () => {
    if (userId) {
      const u = await gaian.getUserById(userId);
      return { source: 'GAIAN_USER_ID', userId: u.id, kycStatus: u.kycStatus };
    }
    const existing = await gaian.findUserByWallet(publicKey);
    if (existing) {
      userId = existing.id;
      return { source: 'wallet_lookup', userId: existing.id, kycStatus: existing.kycStatus };
    }
    const created = await gaian.createUser();
    userId = created.userId;
    const wallet = await gaian.createWallet(userId, publicKey);
    return { source: 'created', userId, wallet };
  });

  if (userId) {
    const uid = userId;
    await runCheck('3. GET /api/v2/users/{id}/markets', () => gaian.getMarkets(uid));

    const markets = await gaian.getMarkets(uid).catch(() => null);
    if (markets && markets.markets['VN']?.status === MarketNotStarted) {
      const user = await gaian.getUserById(uid);
      if (!user.kycStatus || user.kycStatus === 'NOT_STARTED' || user.kycStatus === 'none') {
        await runCheck('3b. Submit sandbox KYC for VN', async () => {
          const cleanId = uid.replace(/[^a-zA-Z0-9]/g, '').slice(0, 12).toUpperCase() || 'TEST01';
          const res = await gaian.submitKyc({
            userId: uid,
            firstName: 'Korpuy',
            lastName: `Test ${cleanId.slice(0, 6)}`,
            email: `korpuy.${cleanId.toLowerCase()}@example.com`,
            gender: 'male',
            dateOfBirth: '1992-05-15',
            nationality: 'VN',
            nationalId: `KP${cleanId}`.slice(0, 20).padEnd(8, '0'),
            type: 'ID_CARD',
            issueDate: '2022-01-10',
            expiryDate: '2032-01-10',
            addressLine1: '123 Testnet Bridge Road',
            city: 'Sandbox City',
            countryOfResidence: 'VN',
            occupation: 'OCC9',
            phoneCountryCode: '+84',
            phoneNumber: '912345678',
          });
          for (let i = 0; i < 10; i += 1) {
            await sleep(1500);
            const m = await gaian.getMarkets(uid);
            const vn = m.markets['VN']?.status;
            if (vn === MarketApproved || (vn !== MarketPending && vn !== MarketNotStarted)) {
              return { submit: res, markets: m.markets };
            }
          }
          return { submit: res, markets: await gaian.getMarkets(uid) };
        });
      }
    }
  }

  const vietQrDocs =
    '00020101021238600010A00000072701300006970407011697040000000000180208QRIBFTTA53037045802VN63047A5B';
  const vietQrBruno =
    '00020101021238570010A00000072701270006970436011310230203300000208QRIBFTTA5303704540735000005802VN630449D2';
  const phQrBruno =
    '00020101021127830012com.p2pqrpay0111GXCHPHM2XXX02089996440303152170200000006560417DWQM4TK3JDNWGQODS5204601653036085802PH5912CH******E E.6010New Lucban610412346304910E';
  const brPixDocs =
    '00020126380014br.gov.bcb.pix0116test@example.com520400005303986540525.005802BR5913FULANO DE TAL6009SAO PAULO62070503***6304EC18';

  await runCheck('4a. parseQr (Docs VietQR, no userId)', () =>
    gaian.parseQr({ qrString: vietQrDocs }),
  );
  if (userId) {
    const uid = userId;
    await runCheck('4b. parseQr (Docs VietQR, with userId + country=VN)', () =>
      gaian.parseQr({ qrString: vietQrDocs, country: 'VN', userId: uid }),
    );
    await runCheck('4c. parseQr (Bruno VietQR, with userId + country=VN)', () =>
      gaian.parseQr({ qrString: vietQrBruno, country: 'VN', userId: uid }),
    );
    await runCheck('4d. parseQr (Bruno PH QR, with userId + country=PH)', () =>
      gaian.parseQr({ qrString: phQrBruno, country: 'PH', userId: uid }),
    );
    await runCheck('4e. parseQr (Docs BR PIX, with userId + country=BR)', () =>
      gaian.parseQr({ qrString: brPixDocs, country: 'BR', userId: uid }),
    );
    await runCheck('5. quoteStellar (Docs VietQR, amount=125000 VND)', () =>
      gaian.quoteStellar({
        qrString: vietQrDocs,
        amount: 125000,
        country: 'VN',
        fromAddress: publicKey,
        userId: uid,
      }),
    );
  }
}

main().catch((err) => {
  console.error('[Diagnose Fatal]', err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
