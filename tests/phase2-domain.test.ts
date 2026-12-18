import assert from 'node:assert/strict';
import test from 'node:test';
import {
  Account,
  Asset,
  Keypair,
  Memo,
  Networks,
  Operation,
  TransactionBuilder,
} from '@stellar/stellar-sdk';

import {
  billMinorToUsdcString,
  billMinorToUsdcStroops,
  splitTotalMinorEvenly,
  summarizeBillPayments,
  validateShareReservationAmount,
} from '../src/lib/bill-math';
import { STELLAR_TESTNET_USDC_CODE, STELLAR_TESTNET_USDC_ISSUER } from '../src/lib/gaian';
import { verifySignedDepositXdrOwnership } from '../src/lib/horizon-verify';
import {
  KorpuyAppError,
  assertReflectorWithinMarketThreshold,
  summarizeQrRail,
} from '../src/lib/korpuy-service';
import { parsePaymentQrLocally } from '../src/lib/qr-parser';
import {
  REFLECTOR_TESTNET_CONTRACT_ID,
  computeUsdcSpreadMetrics,
  evaluateReflectorMarketGuard,
  type ReflectorRatesSnapshot,
} from '../src/lib/reflector';

test('billMinorToUsdcStroops and splitTotalMinorEvenly preserve exact sums', () => {
  assert.equal(billMinorToUsdcStroops(1050n, 'USD'), 105000000n);
  assert.equal(billMinorToUsdcString(1050n, 'USD'), '10.5000000');

  const shares = splitTotalMinorEvenly(1000n, 3);
  assert.deepEqual(shares, [334n, 333n, 333n]);
  assert.equal(shares.reduce((a, b) => a + b, 0n), 1000n);
});

test('summarizeBillPayments locks submitted txs past expiry and frees expired quotes', () => {
  const now = new Date('2026-12-18T12:00:00Z');
  const past = new Date('2026-12-18T11:55:00Z');
  const future = new Date('2026-12-18T12:02:00Z');

  const summary = summarizeBillPayments(
    1000n,
    [
      { status: 'completed', amountMinor: 400n, expiresAt: past },
      // Submitted txs remain reserved while outcome is unknown even past expiresAt
      { status: 'submitted', amountMinor: 300n, expiresAt: past },
      // Active awaiting_signature counts against remaining
      { status: 'awaiting_signature', amountMinor: 100n, expiresAt: future },
      // Expired unsigned quote and failed payment do NOT consume remaining
      { status: 'awaiting_signature', amountMinor: 500n, expiresAt: past },
      { status: 'failed', amountMinor: 200n, expiresAt: future },
    ],
    now,
  );

  assert.equal(summary.completedMinor, 400n);
  assert.equal(summary.pendingOutcomeMinor, 300n);
  assert.equal(summary.activeReservedMinor, 100n);
  assert.equal(summary.remainingMinor, 200n);
});

test('validateShareReservationAmount rejects overspend and sub-minimum remainders', () => {
  assert.doesNotThrow(() =>
    validateShareReservationAmount({ shareMinor: 100n, remainingMinor: 200n, currency: 'USD' }),
  );
  // Paying all remaining is allowed even if exact
  assert.doesNotThrow(() =>
    validateShareReservationAmount({ shareMinor: 200n, remainingMinor: 200n, currency: 'USD' }),
  );
  // Leaving $0.05 (below $0.10 minimum) must reject
  assert.throws(() =>
    validateShareReservationAmount({ shareMinor: 195n, remainingMinor: 200n, currency: 'USD' }),
  );
  // Exceeding remaining balance must reject
  assert.throws(() =>
    validateShareReservationAmount({ shareMinor: 201n, remainingMinor: 200n, currency: 'USD' }),
  );
});

test('verifySignedDepositXdrOwnership verifies payer Ed25519 signature and rejects wrong signer', () => {
  const payer = Keypair.random();
  const impostor = Keypair.random();
  const vault = Keypair.random();
  const usdc = new Asset(STELLAR_TESTNET_USDC_CODE, STELLAR_TESTNET_USDC_ISSUER);
  const nowSec = 1_766_000_000;
  const memo = 'kp_deadbeef1234';

  const account = new Account(payer.publicKey(), '42');
  const tx = new TransactionBuilder(account, {
    fee: '100',
    networkPassphrase: Networks.TESTNET,
    timebounds: { minTime: 0, maxTime: nowSec + 120 },
  })
    .addOperation(
      Operation.payment({
        destination: vault.publicKey(),
        asset: usdc,
        amount: '1.2500000',
      }),
    )
    .addMemo(Memo.text(memo))
    .build();

  tx.sign(payer);

  const verified = verifySignedDepositXdrOwnership({
    signedXdr: tx.toXDR(),
    expectedSourceAddress: payer.publicKey(),
    expectedDestinationAddress: vault.publicKey(),
    expectedAmountUsdc: '1.2500000',
    expectedMemo: memo,
    nowSeconds: nowSec,
  });
  assert.equal(verified.hash.length, 64);

  // Wrong signature (signed by impostor instead of payer)
  const badTx = TransactionBuilder.fromXDR(
    TransactionBuilder.fromXDR(tx.toXDR(), Networks.TESTNET).toXDR(),
    Networks.TESTNET,
  );
  // Build fresh unsigned copy with impostor signature only
  const unsigned = new TransactionBuilder(account, {
    fee: '100',
    networkPassphrase: Networks.TESTNET,
    timebounds: { minTime: 0, maxTime: nowSec + 120 },
  })
    .addOperation(
      Operation.payment({
        destination: vault.publicKey(),
        asset: usdc,
        amount: '1.2500000',
      }),
    )
    .addMemo(Memo.text(memo))
    .build();
  unsigned.sign(impostor);
  assert.equal(badTx.operations.length, 1);

  assert.throws(() =>
    verifySignedDepositXdrOwnership({
      signedXdr: unsigned.toXDR(),
      expectedSourceAddress: payer.publicKey(),
      expectedDestinationAddress: vault.publicKey(),
      expectedAmountUsdc: '1.2500000',
      expectedMemo: memo,
      nowSeconds: nowSec,
    }),
  );
});

test('billMinorToUsdcStroops converts VND and PHP with integer precision and parsePaymentQrLocally detects EMVCo amounts', () => {
  assert.equal(billMinorToUsdcStroops(25400n, 'VND'), 10000000n);
  assert.equal(billMinorToUsdcStroops(250000n, 'VND'), 98425196n);
  assert.equal(billMinorToUsdcStroops(5720n, 'PHP'), 10000000n);

  const openVietQr = parsePaymentQrLocally(
    '00020101021238600010A00000072701300006970407011697040000000000180208QRIBFTTA53037045802VN63047A5B',
  );
  assert.equal(openVietQr.format, 'emvco');
  assert.equal(openVietQr.currency, 'VND');
  assert.equal(openVietQr.hasFixedAmount, false);

  const fixedVietQr = parsePaymentQrLocally(
    '00020101021238570010A00000072701270006970436011310230203300000208QRIBFTTA5303704540735000005802VN630449D2',
  );
  assert.equal(fixedVietQr.format, 'emvco');
  assert.equal(fixedVietQr.hasFixedAmount, true);
  assert.equal(fixedVietQr.fixedAmount, '3500000');

  const fixedSep = parsePaymentQrLocally(
    'web+stellar:pay?destination=GB6FRXPUBOCD4TTZWNWOYATPGPDBLPUUKBGQVIVYEEMA65OPSKSDRHTE&amount=165.35',
  );
  assert.equal(fixedSep.hasFixedAmount, true);
});

function makeReflectorSnapshot(
  overrides: Partial<ReflectorRatesSnapshot> = {},
): ReflectorRatesSnapshot {
  const nowIso = '2026-12-18T14:00:00.000Z';
  return {
    source: 'reflector-testnet',
    contractId: REFLECTOR_TESTNET_CONTRACT_ID,
    rpcUrl: 'https://soroban-testnet.stellar.org',
    decimals: 14,
    usdcPriceUsd: 0.9997,
    usdcSpreadPct: 0.03,
    withinMarketThreshold: true,
    xlmPriceUsd: 0.1149,
    eurcPriceUsd: 1.07,
    oracleTimestampIso: nowIso,
    fetchedAtIso: nowIso,
    ...overrides,
  };
}

test('computeUsdcSpreadMetrics & evaluateReflectorMarketGuard enforce 0.4% peg threshold and fail closed on invalid prices', () => {
  assert.deepEqual(computeUsdcSpreadMetrics(0.996), {
    usdcSpreadPct: 0.4,
    withinMarketThreshold: true,
  });
  assert.deepEqual(computeUsdcSpreadMetrics(0.9959), {
    usdcSpreadPct: 0.41,
    withinMarketThreshold: false,
  });
  assert.equal(computeUsdcSpreadMetrics(0).withinMarketThreshold, false);
  assert.equal(computeUsdcSpreadMetrics(Number.NaN).withinMarketThreshold, false);

  const healthy = evaluateReflectorMarketGuard(makeReflectorSnapshot());
  assert.equal(healthy.ok, true);

  // Even if withinMarketThreshold flag is true, spread > 0.4% fails closed
  const mismatched = evaluateReflectorMarketGuard(
    makeReflectorSnapshot({ usdcPriceUsd: 1.02, usdcSpreadPct: 2.0, withinMarketThreshold: true }),
  );
  assert.equal(mismatched.ok, false);
  if (!mismatched.ok) {
    assert.match(mismatched.reason, /Reflector SEP-40 paused checkout/);
  }
});

test('assertReflectorWithinMarketThreshold allows healthy quotes and rolls back with HTTP 422 when spread exceeds threshold', async () => {
  let rolledBackReason: string | null = null;
  const okSnap = await assertReflectorWithinMarketThreshold({
    getReflectorRates: async () => makeReflectorSnapshot({ usdcPriceUsd: 0.9998, usdcSpreadPct: 0.02 }),
    onBlocked: async (reason) => {
      rolledBackReason = reason;
    },
  });
  assert.equal(okSnap.withinMarketThreshold, true);
  assert.equal(rolledBackReason, null);

  await assert.rejects(
    () =>
      assertReflectorWithinMarketThreshold({
        getReflectorRates: async () =>
          makeReflectorSnapshot({
            usdcPriceUsd: 0.985,
            usdcSpreadPct: 1.5,
            withinMarketThreshold: false,
          }),
        onBlocked: async (reason) => {
          rolledBackReason = reason;
        },
      }),
    (err: unknown) => {
      assert.ok(err instanceof KorpuyAppError);
      assert.equal(err.statusCode, 422);
      assert.equal(err.details?.code, 'REFLECTOR_SPREAD_EXCEEDED');
      assert.ok(err.details?.reflector);
      return true;
    },
  );
  assert.match(rolledBackReason ?? '', /1\.5% spread/);
});

test('summarizeQrRail extracts safe EMVCo VietQR/QR Ph metadata without exposing raw qrString', () => {
  const viet = summarizeQrRail(
    '00020101021238600010A00000072701300006970407011697040000000000180208QRIBFTTA53037045802VN63047A5B',
  );
  assert.deepEqual(viet, {
    format: 'emvco',
    label: 'VietQR (EMVCo)',
    country: 'VN',
    currency: 'VND',
    hasFixedAmount: false,
  });
  assert.equal('rawText' in (viet ?? {}), false);

  assert.equal(summarizeQrRail(null), null);
  assert.equal(summarizeQrRail('plain unknown string'), null);
});
