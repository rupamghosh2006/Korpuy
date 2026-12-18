import crypto from 'node:crypto';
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
  LocalPrivateKeySigner,
  buildCanonicalString as sdkBuildCanonicalString,
  computeHMAC as sdkComputeHMAC,
} from '@fystack/sdk';

import {
  FYSTACK_SANDBOX_BASE_URL,
  assertSandboxAndTestnetOnly,
  loadFystackServerConfig,
} from '../src/lib/env';
import {
  buildFystackCanonicalString,
  reserveUniqueSigningTimestamp,
  signFystackEd25519,
  signFystackHmac,
} from '../src/lib/fystack';
import {
  STELLAR_TESTNET_USDC_CODE,
  STELLAR_TESTNET_USDC_ISSUER,
  type PlaceStellarOrderData,
} from '../src/lib/gaian';
import {
  formatMinorUnits,
  majorAmountToMinorUnits,
  minorUnitsToMajorNumber,
  parseDecimalToMinorUnits,
} from '../src/lib/money';
import { verifyAndDecodeStellarOrderXdr, verifyStellarDepositXdr } from '../src/lib/stellar';

test('assertSandboxAndTestnetOnly rejects mainnet and production targets', () => {
  assert.doesNotThrow(() =>
    assertSandboxAndTestnetOnly({
      gaianEnv: 'sandbox',
      gaianBaseUrl: 'https://sandbox.gaian.network',
      stellarNetwork: 'testnet',
      horizonUrl: 'https://horizon-testnet.stellar.org',
    }),
  );

  assert.throws(() =>
    assertSandboxAndTestnetOnly({
      gaianEnv: 'production',
      stellarNetwork: 'testnet',
    }),
  );

  assert.throws(() =>
    assertSandboxAndTestnetOnly({
      gaianEnv: 'sandbox',
      gaianBaseUrl: 'https://api.gaian.network',
      stellarNetwork: 'testnet',
    }),
  );

  assert.throws(() =>
    assertSandboxAndTestnetOnly({
      gaianEnv: 'sandbox',
      stellarNetwork: 'public',
    }),
  );

  assert.throws(() =>
    assertSandboxAndTestnetOnly({
      gaianEnv: 'sandbox',
      stellarNetwork: 'testnet',
      horizonUrl: 'https://horizon.stellar.org',
    }),
  );

  // Fystack production/mainnet rejection guards
  assert.doesNotThrow(() =>
    assertSandboxAndTestnetOnly({
      fystackEnv: 'sandbox',
      fystackBaseUrl: FYSTACK_SANDBOX_BASE_URL,
      stellarNetwork: 'testnet',
      horizonUrl: 'https://horizon-testnet.stellar.org',
      sorobanRpcUrl: 'https://soroban-testnet.stellar.org',
    }),
  );

  assert.throws(() =>
    assertSandboxAndTestnetOnly({
      fystackEnv: 'production',
      stellarNetwork: 'testnet',
    }),
  );

  assert.throws(() =>
    assertSandboxAndTestnetOnly({
      fystackEnv: 'sandbox',
      fystackBaseUrl: 'https://api.fystack.io',
      stellarNetwork: 'testnet',
    }),
  );

  assert.throws(() =>
    assertSandboxAndTestnetOnly({
      fystackEnv: 'sandbox',
      fystackBaseUrl: 'https://app.fystack.io',
      stellarNetwork: 'testnet',
    }),
  );

  assert.throws(() =>
    assertSandboxAndTestnetOnly({
      fystackEnv: 'sandbox',
      fystackBaseUrl: FYSTACK_SANDBOX_BASE_URL,
      stellarNetwork: 'testnet',
      sorobanRpcUrl: 'https://mainnet.sorobanrpc.com',
    }),
  );

  const loadedCfg = loadFystackServerConfig({
    FYSTACK_API_KEY: 'key_test',
    FYSTACK_API_SECRET: 'secret_test',
    FYSTACK_WORKSPACE_ID: 'ws_test',
    FYSTACK_ENV: 'sandbox',
    FYSTACK_BASE_URL: FYSTACK_SANDBOX_BASE_URL,
    STELLAR_NETWORK: 'testnet',
  });
  assert.equal(loadedCfg.fystackBaseUrl, FYSTACK_SANDBOX_BASE_URL);
});

test('money helpers convert decimal strings and minor units without float precision loss', () => {
  assert.equal(parseDecimalToMinorUnits('10.2500000', 7), 102500000n);
  assert.equal(formatMinorUnits(102500000n, 7), '10.2500000');
  assert.equal(formatMinorUnits(102500000n, 7, true), '10.25');
  assert.equal(majorAmountToMinorUnits(125000, 'VND'), 125000n);
  assert.equal(majorAmountToMinorUnits('25.50', 'BRL'), 2550n);
  assert.equal(minorUnitsToMajorNumber(2550n, 2), 25.5);
  assert.throws(() => parseDecimalToMinorUnits('10.123', 2));
  assert.throws(() => parseDecimalToMinorUnits('-5', 2));
});

test('verifyAndDecodeStellarOrderXdr validates all required Stellar XDR fields', () => {
  const payer = Keypair.random();
  const deposit = Keypair.random();
  const usdc = new Asset(STELLAR_TESTNET_USDC_CODE, STELLAR_TESTNET_USDC_ISSUER);
  const nowSec = 1_760_000_000;
  const maxTime = nowSec + 120;
  const memo = '3f9a2c5b7d1e';

  const account = new Account(payer.publicKey(), '100');
  const tx = new TransactionBuilder(account, {
    fee: '100',
    networkPassphrase: Networks.TESTNET,
    timebounds: { minTime: 0, maxTime },
  })
    .addOperation(
      Operation.payment({
        destination: deposit.publicKey(),
        asset: usdc,
        amount: '5.1250000',
      }),
    )
    .addMemo(Memo.text(memo))
    .build();

  const baseOrder: PlaceStellarOrderData = {
    orderId: 'ord_3f9a2c5b7d1e',
    status: 1,
    statusLabel: 'awaiting_deposit',
    chainId: 148,
    depositAddress: deposit.publicKey(),
    encodedTransaction: tx.toXDR(),
    expiresAt: new Date(maxTime * 1000).toISOString(),
    memo,
    settlementAmount: '5.1250000',
    settlementCurrency: 'USDC',
    tokenAddress: `${STELLAR_TESTNET_USDC_CODE}:${STELLAR_TESTNET_USDC_ISSUER}`,
    settlementAmountBaseUnits: '51250000',
  };

  const verified = verifyAndDecodeStellarOrderXdr({
    order: baseOrder,
    expectedFromAddress: payer.publicKey(),
    nowSeconds: nowSec,
  });
  assert.equal(verified.memo, memo);
  assert.equal(verified.amountStroops, 51250000n);
  assert.equal(verified.destination, deposit.publicKey());

  // Tamper memo expectation -> must fail
  assert.throws(() =>
    verifyAndDecodeStellarOrderXdr({
      order: { ...baseOrder, memo: 'wrong_memo' },
      expectedFromAddress: payer.publicKey(),
      nowSeconds: nowSec,
    }),
  );

  // Tamper source payer -> must fail
  assert.throws(() =>
    verifyAndDecodeStellarOrderXdr({
      order: baseOrder,
      expectedFromAddress: Keypair.random().publicKey(),
      nowSeconds: nowSec,
    }),
  );

  // Tamper destination -> must fail
  assert.throws(() =>
    verifyAndDecodeStellarOrderXdr({
      order: { ...baseOrder, depositAddress: Keypair.random().publicKey() },
      expectedFromAddress: payer.publicKey(),
      nowSeconds: nowSec,
    }),
  );

  // Tamper amount -> must fail
  assert.throws(() =>
    verifyAndDecodeStellarOrderXdr({
      order: { ...baseOrder, settlementAmount: '5.1250001', settlementAmountBaseUnits: '51250001' },
      expectedFromAddress: payer.publicKey(),
      nowSeconds: nowSec,
    }),
  );

  // Expired timebound -> must fail
  assert.throws(() =>
    verifyAndDecodeStellarOrderXdr({
      order: baseOrder,
      expectedFromAddress: payer.publicKey(),
      nowSeconds: maxTime + 1,
    }),
  );

  // Mainnet Circle USDC issuer -> must fail even if XDR structure is otherwise valid
  const mainnetUsdc = new Asset('USDC', 'GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN');
  const mainnetAssetTx = new TransactionBuilder(account, {
    fee: '100',
    networkPassphrase: Networks.TESTNET,
    timebounds: { minTime: 0, maxTime },
  })
    .addOperation(
      Operation.payment({
        destination: deposit.publicKey(),
        asset: mainnetUsdc,
        amount: '5.1250000',
      }),
    )
    .addMemo(Memo.text(memo))
    .build();

  assert.throws(() =>
    verifyAndDecodeStellarOrderXdr({
      order: { ...baseOrder, encodedTransaction: mainnetAssetTx.toXDR() },
      expectedFromAddress: payer.publicKey(),
      nowSeconds: nowSec,
    }),
  );

  // Wrong chainId -> must fail
  assert.throws(() =>
    verifyAndDecodeStellarOrderXdr({
      order: { ...baseOrder, chainId: 8453 },
      expectedFromAddress: payer.publicKey(),
      nowSeconds: nowSec,
    }),
  );

  // Multi-operation XDR -> must fail
  const multiOpTx = new TransactionBuilder(account, {
    fee: '100',
    networkPassphrase: Networks.TESTNET,
    timebounds: { minTime: 0, maxTime },
  })
    .addOperation(
      Operation.payment({
        destination: deposit.publicKey(),
        asset: usdc,
        amount: '5.1250000',
      }),
    )
    .addOperation(
      Operation.payment({
        destination: Keypair.random().publicKey(),
        asset: usdc,
        amount: '1.0000000',
      }),
    )
    .addMemo(Memo.text(memo))
    .build();

  assert.throws(() =>
    verifyAndDecodeStellarOrderXdr({
      order: { ...baseOrder, encodedTransaction: multiOpTx.toXDR() },
      expectedFromAddress: payer.publicKey(),
      nowSeconds: nowSec,
    }),
  );

  // Valid XLM path payment order -> must pass
  const xlmPathTx = new TransactionBuilder(account, {
    fee: '100',
    networkPassphrase: Networks.TESTNET,
    timebounds: { minTime: 0, maxTime },
  })
    .addOperation(
      Operation.pathPaymentStrictReceive({
        sendAsset: Asset.native(),
        sendMax: '50.5000000',
        destination: deposit.publicKey(),
        destAsset: usdc,
        destAmount: '5.1250000',
        path: [],
      }),
    )
    .addMemo(Memo.text(memo))
    .build();

  const verifiedXlm = verifyAndDecodeStellarOrderXdr({
    order: {
      ...baseOrder,
      encodedTransaction: xlmPathTx.toXDR(),
      sourceAsset: 'XLM',
      sendMax: '50.5000000',
    },
    expectedFromAddress: payer.publicKey(),
    nowSeconds: nowSec,
  });
  assert.equal(verifiedXlm.operationType, 'pathPaymentStrictReceive');
  assert.equal(verifiedXlm.amountStroops, 51250000n);
});

test('Fystack HMAC canonical signing matches @fystack/sdk byte-for-byte', async () => {
  const apiSecret = 'test_sandbox_hmac_secret_123';
  const params = {
    method: 'POST',
    path: '/api/v1/wallets',
    timestamp: '1765900000',
    body: JSON.stringify({ name: 'Korpuy Bridge Wallet', wallet_type: 'mpc' }),
  };

  assert.equal(buildFystackCanonicalString(params), sdkBuildCanonicalString(params));

  const ourSign = signFystackHmac({ apiSecret, ...params });
  const sdkHex = await sdkComputeHMAC(apiSecret, params);
  const sdkSign = Buffer.from(sdkHex, 'utf8').toString('base64');
  assert.equal(ourSign, sdkSign);

  // Client Key Pair (Ed25519) signing parity check against @fystack/sdk LocalPrivateKeySigner
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519', {
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
  const edSign = signFystackEd25519({ privateKeyPem: privateKey, ...params });
  const sdkEdSigner = new LocalPrivateKeySigner(privateKey);
  const sdkEdSign = await sdkEdSigner.sign(buildFystackCanonicalString(params));
  assert.equal(edSign, sdkEdSign);
  assert.equal(
    crypto.verify(
      null,
      Buffer.from(buildFystackCanonicalString(params), 'utf8'),
      publicKey,
      Buffer.from(edSign, 'base64'),
    ),
    true,
  );

  const edCfg = loadFystackServerConfig({
    FYSTACK_API_KEY: 'key_ed_test',
    FYSTACK_PRIVATE_KEY: privateKey.replace(/\r?\n/g, '\\n'),
    FYSTACK_WORKSPACE_ID: 'ws_test',
    FYSTACK_ENV: 'sandbox',
    FYSTACK_BASE_URL: FYSTACK_SANDBOX_BASE_URL,
    STELLAR_NETWORK: 'testnet',
  });
  assert.equal(edCfg.privateKeyPem?.includes('BEGIN PRIVATE KEY'), true);

  const tuple = `replay-test-${Date.now()}`;
  const [ts1, ts2] = await Promise.all([
    reserveUniqueSigningTimestamp(tuple),
    reserveUniqueSigningTimestamp(tuple),
  ]);
  assert.notEqual(ts1, ts2);
  assert.equal(Number(ts2) > Number(ts1), true);
});

test('verifyStellarDepositXdr validates Fystack MPC deposit XDR and rejects tampering', () => {
  const payer = Keypair.random();
  const fystackVault = Keypair.random();
  const usdc = new Asset(STELLAR_TESTNET_USDC_CODE, STELLAR_TESTNET_USDC_ISSUER);
  const nowSec = 1_765_900_000;
  const maxTime = nowSec + 120;
  const memo = 'kp_a1b2c3d4';

  const account = new Account(payer.publicKey(), '10');
  const tx = new TransactionBuilder(account, {
    fee: '100',
    networkPassphrase: Networks.TESTNET,
    timebounds: { minTime: 0, maxTime },
  })
    .addOperation(
      Operation.payment({
        destination: fystackVault.publicKey(),
        asset: usdc,
        amount: '1.5000000',
      }),
    )
    .addMemo(Memo.text(memo))
    .build();

  const xdr = tx.toXDR();
  const verified = verifyStellarDepositXdr({
    xdr,
    expectedFromAddress: payer.publicKey(),
    expectedDestinationAddress: fystackVault.publicKey(),
    expectedAmountUsdc: '1.5000000',
    expectedMemo: memo,
    nowSeconds: nowSec,
  });
  assert.equal(verified.amountStroops, 15000000n);
  assert.equal(verified.destination, fystackVault.publicKey());
  assert.equal(verified.memo, memo);

  assert.throws(() =>
    verifyStellarDepositXdr({
      xdr,
      expectedFromAddress: payer.publicKey(),
      expectedDestinationAddress: Keypair.random().publicKey(),
      expectedAmountUsdc: '1.5000000',
      expectedMemo: memo,
      nowSeconds: nowSec,
    }),
  );

  assert.throws(() =>
    verifyStellarDepositXdr({
      xdr,
      expectedFromAddress: payer.publicKey(),
      expectedDestinationAddress: fystackVault.publicKey(),
      expectedAmountUsdc: '2.0000000',
      expectedMemo: memo,
      nowSeconds: nowSec,
    }),
  );

  assert.throws(() =>
    verifyStellarDepositXdr({
      xdr,
      expectedFromAddress: payer.publicKey(),
      expectedDestinationAddress: fystackVault.publicKey(),
      expectedAmountUsdc: '1.5000000',
      expectedMemo: 'wrong_memo',
      nowSeconds: nowSec,
    }),
  );
});
