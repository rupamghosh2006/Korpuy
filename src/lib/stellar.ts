import {
  Asset,
  BASE_FEE,
  FeeBumpTransaction,
  Horizon,
  Keypair,
  Memo,
  MemoText,
  Networks,
  Operation,
  StrKey,
  Transaction,
  TransactionBuilder,
} from '@stellar/stellar-sdk';

import { STELLAR_TESTNET_HORIZON_DEFAULT, assertSandboxAndTestnetOnly } from './env';
import {
  CHAIN_ID_STELLAR,
  STELLAR_SETTLEMENT_CURRENCY,
  STELLAR_TESTNET_USDC_CODE,
  STELLAR_TESTNET_USDC_ISSUER,
  type PlaceStellarOrderData,
} from './gaian';
import { formatMinorUnits, parseDecimalToMinorUnits } from './money';

const STELLAR_DECIMALS = 7;
const MAX_REASONABLE_FEE_STROOPS = 10_000_000; // 1 XLM safety ceiling against fee-drain XDR

export interface WalletReadiness {
  address: string;
  accountExists: boolean;
  xlmBalance: string;
  hasUsdcTrustline: boolean;
  usdcBalance: string;
  isReady: boolean;
  missingItems: string[];
  fixSteps: string[];
}

export interface VerifiedStellarOrderXdr {
  tx: Transaction;
  networkPassphrase: string;
  source: string;
  destination: string;
  operationType: 'payment' | 'pathPaymentStrictReceive';
  assetCode: string;
  assetIssuer: string;
  amountStroops: bigint;
  memo: string;
  maxTime: number;
  feeStroops: number;
}

/** Creates a Stellar Testnet Horizon client, refusing mainnet URLs. */
export function createTestnetHorizonServer(
  horizonUrl: string = STELLAR_TESTNET_HORIZON_DEFAULT,
): Horizon.Server {
  assertSandboxAndTestnetOnly({
    gaianEnv: 'sandbox',
    stellarNetwork: 'testnet',
    horizonUrl,
  });
  return new Horizon.Server(horizonUrl);
}

/** Returns the Stellar Expert Testnet explorer URL for a transaction hash. */
export function stellarExpertTestnetTxUrl(txHash: string): string {
  return `https://stellar.expert/explorer/testnet/tx/${encodeURIComponent(txHash)}`;
}

/**
 * Checks whether a Stellar Testnet account exists, has enough XLM for reserve/fees,
 * has Circle's testnet USDC trustline, and holds sufficient USDC (or XLM).
 */
export async function checkTestnetWalletReadiness(params: {
  address: string;
  requiredUsdc?: string | undefined;
  sourceAsset?: 'USDC' | 'XLM' | undefined;
  horizonUrl?: string | undefined;
}): Promise<WalletReadiness> {
  if (!StrKey.isValidEd25519PublicKey(params.address)) {
    throw new Error(`Invalid Stellar public key: "${params.address}"`);
  }

  const server = createTestnetHorizonServer(params.horizonUrl);
  const sourceAsset = params.sourceAsset ?? 'USDC';

  let account: Horizon.AccountResponse;
  try {
    account = await server.loadAccount(params.address);
  } catch (err) {
    const status = (err as { response?: { status?: number } } | null)?.response?.status;
    if (status === 404) {
      return {
        address: params.address,
        accountExists: false,
        xlmBalance: '0',
        hasUsdcTrustline: false,
        usdcBalance: '0',
        isReady: false,
        missingItems: ['Account is not funded on Stellar Testnet'],
        fixSteps: [
          `Fund this account with testnet XLM via Friendbot: https://friendbot.stellar.org/?addr=${params.address}`,
          `Add a trustline for Circle Testnet USDC (${STELLAR_TESTNET_USDC_CODE}:${STELLAR_TESTNET_USDC_ISSUER})`,
          'Get testnet USDC from https://faucet.circle.com (select Stellar Testnet) or swap testnet XLM on Stellar DEX',
        ],
      };
    }
    throw err;
  }

  const nativeBal = account.balances.find((b) => b.asset_type === 'native');
  const usdcBal = account.balances.find(
    (b) =>
      (b.asset_type === 'credit_alphanum4' || b.asset_type === 'credit_alphanum12') &&
      b.asset_code === STELLAR_TESTNET_USDC_CODE &&
      b.asset_issuer === STELLAR_TESTNET_USDC_ISSUER,
  );

  const xlmBalance = nativeBal?.balance ?? '0';
  const usdcBalance = usdcBal?.balance ?? '0';
  const hasUsdcTrustline = Boolean(usdcBal);

  const xlmStroops = parseDecimalToMinorUnits(xlmBalance, STELLAR_DECIMALS);
  // Base reserve is 0.5 XLM * (2 + subentry_count); leave at least 1.5 XLM when possible,
  // and strictly require > 1.0 XLM + 0.1 XLM buffer for fees.
  const subentries = account.subentry_count ?? 0;
  const minReserveStroops = BigInt(2 + subentries) * 5_000_000n;
  const minSpendableBufferStroops = 500_000n; // 0.05 XLM fee headroom

  const missingItems: string[] = [];
  const fixSteps: string[] = [];

  if (xlmStroops < minReserveStroops + minSpendableBufferStroops) {
    missingItems.push(
      `Insufficient testnet XLM (${xlmBalance} XLM; need above reserve + fees for ${subentries} subentries)`,
    );
    fixSteps.push(
      `Top up testnet XLM via Friendbot: https://friendbot.stellar.org/?addr=${params.address}`,
    );
  }

  if (sourceAsset === 'USDC') {
    if (!hasUsdcTrustline) {
      missingItems.push(
        `Missing trustline for Circle Testnet USDC (${STELLAR_TESTNET_USDC_CODE}:${STELLAR_TESTNET_USDC_ISSUER})`,
      );
      fixSteps.push(
        `Add a ChangeTrust operation for ${STELLAR_TESTNET_USDC_CODE}:${STELLAR_TESTNET_USDC_ISSUER} on Stellar Testnet (e.g. via Stellar Laboratory or your wallet)`,
      );
    }

    const usdcStroops = parseDecimalToMinorUnits(usdcBalance, STELLAR_DECIMALS);
    const neededStroops = params.requiredUsdc
      ? parseDecimalToMinorUnits(params.requiredUsdc, STELLAR_DECIMALS)
      : 1n;

    if (usdcStroops < neededStroops) {
      missingItems.push(
        params.requiredUsdc
          ? `Insufficient testnet USDC balance (${usdcBalance} USDC < ${params.requiredUsdc} USDC needed)`
          : `Testnet USDC balance is ${usdcBalance}`,
      );
      fixSteps.push(
        `Request testnet USDC for ${params.address} from https://faucet.circle.com (Stellar Testnet) or swap XLM for USDC on Stellar Testnet DEX`,
      );
    }
  }

  return {
    address: params.address,
    accountExists: true,
    xlmBalance,
    hasUsdcTrustline,
    usdcBalance,
    isReady: missingItems.length === 0,
    missingItems,
    fixSteps,
  };
}

function decodeMemoText(value: unknown): string {
  if (typeof value === 'string') return value;
  if (value instanceof Uint8Array) return new TextDecoder().decode(value);
  throw new Error('Unsupported Stellar memo value representation');
}

function parseTokenAddress(tokenAddress: string): { code: string; issuer: string } {
  const parts = tokenAddress.split(':');
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    throw new Error(`Unexpected Stellar tokenAddress format: "${tokenAddress}"`);
  }
  return { code: parts[0], issuer: parts[1] };
}

/** Shared Testnet USDC Asset instance. */
export function circleTestnetUsdcAsset(): Asset {
  return new Asset(STELLAR_TESTNET_USDC_CODE, STELLAR_TESTNET_USDC_ISSUER);
}

/** Funds a Stellar Testnet public key via Friendbot (refused outside testnet). */
export async function fundAccountWithFriendbot(address: string): Promise<{ txHash?: string }> {
  if (!StrKey.isValidEd25519PublicKey(address)) {
    throw new Error(`Invalid Stellar public key for Friendbot: "${address}"`);
  }
  assertSandboxAndTestnetOnly({ stellarNetwork: 'testnet' });

  const url = `https://friendbot.stellar.org/?addr=${encodeURIComponent(address)}`;
  const res = await fetch(url);
  const text = await res.text();
  let parsed: { hash?: string; detail?: string; title?: string } | undefined;
  try {
    parsed = text ? (JSON.parse(text) as { hash?: string; detail?: string; title?: string }) : undefined;
  } catch {
    parsed = undefined;
  }

  if (!res.ok) {
    throw new Error(
      `Friendbot funding failed (${res.status}): ${parsed?.detail || parsed?.title || text}`,
    );
  }

  return parsed?.hash ? { txHash: parsed.hash } : {};
}

/**
 * Builds an unsigned Stellar Testnet USDC payment XDR with MEMO_TEXT and a
 * bounded expiration window, ready for browser wallet (Cavos / Freighter) or CLI signing.
 */
export async function buildUnsignedStellarUsdcPaymentXdr(params: {
  sourceAddress: string;
  destinationAddress: string;
  amountUsdc: string;
  memo: string;
  timeBoundsSeconds?: number | undefined;
  horizonUrl?: string | undefined;
}): Promise<{ xdr: string; amountUsdc: string; amountStroops: bigint; maxTime: number }> {
  if (!StrKey.isValidEd25519PublicKey(params.sourceAddress)) {
    throw new Error(`Invalid Stellar source public key: "${params.sourceAddress}"`);
  }
  if (!StrKey.isValidEd25519PublicKey(params.destinationAddress)) {
    throw new Error(`Invalid Stellar destination public key: "${params.destinationAddress}"`);
  }

  const memoBytes = new TextEncoder().encode(params.memo);
  if (memoBytes.length === 0 || memoBytes.length > 28) {
    throw new Error(`Stellar MEMO_TEXT must be 1..28 UTF-8 bytes (got ${memoBytes.length})`);
  }

  const amountStroops = parseDecimalToMinorUnits(params.amountUsdc, STELLAR_DECIMALS);
  if (amountStroops <= 0n) {
    throw new Error(`USDC amount must be positive (got "${params.amountUsdc}")`);
  }
  const normalizedAmount = formatMinorUnits(amountStroops, STELLAR_DECIMALS);

  const server = createTestnetHorizonServer(params.horizonUrl);
  const sourceAccount = await server.loadAccount(params.sourceAddress);
  const timeout = params.timeBoundsSeconds ?? 120;
  const maxTime = Math.floor(Date.now() / 1000) + timeout;

  const tx = new TransactionBuilder(sourceAccount, {
    fee: BASE_FEE,
    networkPassphrase: Networks.TESTNET,
  })
    .addOperation(
      Operation.payment({
        destination: params.destinationAddress,
        asset: circleTestnetUsdcAsset(),
        amount: normalizedAmount,
      }),
    )
    .addMemo(Memo.text(params.memo))
    .setTimeout(timeout)
    .build();

  return {
    xdr: tx.toXDR(),
    amountUsdc: normalizedAmount,
    amountStroops,
    maxTime,
  };
}

function decodeAndValidateEnvelope(params: {
  encodedTransaction: string;
  expectedFromAddress: string;
  expectedMemo: string;
  nowSeconds: number;
}): {
  parsed: Transaction;
  decodedMemo: string;
  maxTime: number;
  feeStroops: number;
  op: Transaction['operations'][number];
} {
  if (!params.expectedMemo || params.expectedMemo.trim().length === 0) {
    throw new Error('Transaction requires a non-empty Stellar memo');
  }

  let parsed: Transaction | FeeBumpTransaction;
  try {
    parsed = TransactionBuilder.fromXDR(params.encodedTransaction, Networks.TESTNET);
  } catch (err) {
    throw new Error(
      `Failed to decode Stellar XDR for Testnet: ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  if (parsed instanceof FeeBumpTransaction || !(parsed instanceof Transaction)) {
    throw new Error('Refusing unexpected FeeBumpTransaction XDR');
  }
  if (parsed.networkPassphrase !== Networks.TESTNET) {
    throw new Error(`Refusing non-testnet XDR network: "${parsed.networkPassphrase}"`);
  }
  if (parsed.source !== params.expectedFromAddress) {
    throw new Error(
      `XDR source mismatch: expected ${params.expectedFromAddress}, got ${parsed.source}`,
    );
  }

  const feeStroops = Number(parsed.fee);
  if (
    !Number.isSafeInteger(feeStroops) ||
    feeStroops <= 0 ||
    feeStroops > MAX_REASONABLE_FEE_STROOPS
  ) {
    throw new Error(`XDR fee outside safe range: ${parsed.fee}`);
  }

  const maxTimeRaw = parsed.timeBounds?.maxTime;
  const maxTime = maxTimeRaw ? Number(maxTimeRaw) : 0;
  if (!Number.isFinite(maxTime) || maxTime <= params.nowSeconds) {
    throw new Error(
      `XDR timebounds already expired or missing (maxTime=${String(maxTimeRaw ?? 'none')}, now=${params.nowSeconds})`,
    );
  }

  if (parsed.memo.type !== MemoText) {
    throw new Error(`XDR memo type must be MEMO_TEXT, got "${parsed.memo.type}"`);
  }
  const decodedMemo = decodeMemoText(parsed.memo.value);
  if (decodedMemo !== params.expectedMemo) {
    throw new Error(`XDR memo mismatch: expected "${params.expectedMemo}", got "${decodedMemo}"`);
  }

  if (parsed.operations.length !== 1) {
    throw new Error(`Expected exactly 1 operation in XDR, found ${parsed.operations.length}`);
  }

  const op = parsed.operations[0]!;
  if (op.source && op.source !== params.expectedFromAddress) {
    throw new Error(
      `XDR operation source mismatch: expected ${params.expectedFromAddress}, got ${op.source}`,
    );
  }

  return { parsed, decodedMemo, maxTime, feeStroops, op };
}

/**
 * Verifies an unsigned Stellar Testnet Circle USDC deposit XDR (for Fystack MPC deposit flows)
 * before a wallet signs it.
 */
export function verifyStellarDepositXdr(params: {
  xdr: string;
  expectedFromAddress: string;
  expectedDestinationAddress: string;
  expectedAmountUsdc: string;
  expectedMemo: string;
  nowSeconds?: number | undefined;
}): VerifiedStellarOrderXdr {
  const nowSeconds = params.nowSeconds ?? Math.floor(Date.now() / 1000);
  const { parsed, decodedMemo, maxTime, feeStroops, op } = decodeAndValidateEnvelope({
    encodedTransaction: params.xdr,
    expectedFromAddress: params.expectedFromAddress,
    expectedMemo: params.expectedMemo,
    nowSeconds,
  });

  if (op.type !== 'payment') {
    throw new Error(`Expected payment operation for USDC deposit, got "${op.type}"`);
  }
  if (op.destination !== params.expectedDestinationAddress) {
    throw new Error(
      `Destination mismatch: expected ${params.expectedDestinationAddress}, got ${op.destination}`,
    );
  }
  if (
    op.asset.isNative() ||
    op.asset.getCode() !== STELLAR_TESTNET_USDC_CODE ||
    op.asset.getIssuer() !== STELLAR_TESTNET_USDC_ISSUER
  ) {
    throw new Error(
      `Asset mismatch: expected ${STELLAR_TESTNET_USDC_CODE}:${STELLAR_TESTNET_USDC_ISSUER}, got ${op.asset.getCode()}:${op.asset.getIssuer()}`,
    );
  }

  const expectedStroops = parseDecimalToMinorUnits(params.expectedAmountUsdc, STELLAR_DECIMALS);
  const opAmountStroops = parseDecimalToMinorUnits(op.amount, STELLAR_DECIMALS);
  if (opAmountStroops !== expectedStroops) {
    throw new Error(
      `Amount mismatch: expected ${expectedStroops.toString()} stroops, got ${opAmountStroops.toString()}`,
    );
  }

  return {
    tx: parsed,
    networkPassphrase: parsed.networkPassphrase,
    source: parsed.source,
    destination: op.destination,
    operationType: 'payment',
    assetCode: STELLAR_TESTNET_USDC_CODE,
    assetIssuer: STELLAR_TESTNET_USDC_ISSUER,
    amountStroops: opAmountStroops,
    memo: decodedMemo,
    maxTime,
    feeStroops,
  };
}

/**
 * Decodes Gaian's unsigned base64 XDR and verifies network, source, destination,
 * asset, amount, memo, timebound, and fee before any wallet signs it.
 */
export function verifyAndDecodeStellarOrderXdr(params: {
  order: PlaceStellarOrderData;
  expectedFromAddress: string;
  nowSeconds?: number | undefined;
}): VerifiedStellarOrderXdr {
  const { order, expectedFromAddress } = params;
  const nowSeconds = params.nowSeconds ?? Math.floor(Date.now() / 1000);

  if (order.chainId !== CHAIN_ID_STELLAR) {
    throw new Error(`Refusing non-Stellar chainId: ${String(order.chainId)}`);
  }
  if (order.settlementCurrency !== STELLAR_SETTLEMENT_CURRENCY) {
    throw new Error(`Refusing non-USDC settlementCurrency: ${order.settlementCurrency}`);
  }
  if (!order.memo || order.memo.trim().length === 0) {
    throw new Error('Order response is missing required Stellar memo');
  }

  const { parsed, decodedMemo, maxTime, feeStroops, op } = decodeAndValidateEnvelope({
    encodedTransaction: order.encodedTransaction,
    expectedFromAddress,
    expectedMemo: order.memo,
    nowSeconds,
  });

  const { code: expectedCode, issuer: expectedIssuer } = parseTokenAddress(order.tokenAddress);
  if (expectedCode !== STELLAR_TESTNET_USDC_CODE || expectedIssuer !== STELLAR_TESTNET_USDC_ISSUER) {
    throw new Error(
      `Unexpected Stellar asset in order: ${expectedCode}:${expectedIssuer} (expected Circle Testnet ${STELLAR_TESTNET_USDC_CODE}:${STELLAR_TESTNET_USDC_ISSUER})`,
    );
  }

  const expectedBaseUnits = BigInt(order.settlementAmountBaseUnits);
  const expectedFromSettlementStr = parseDecimalToMinorUnits(
    order.settlementAmount,
    STELLAR_DECIMALS,
  );
  if (expectedBaseUnits !== expectedFromSettlementStr) {
    throw new Error(
      `Order amount mismatch between settlementAmount (${order.settlementAmount}) and base units (${order.settlementAmountBaseUnits})`,
    );
  }

  if (order.sourceAsset === 'XLM') {
    if (op.type !== 'pathPaymentStrictReceive') {
      throw new Error(`Expected pathPaymentStrictReceive operation for XLM order, got "${op.type}"`);
    }
    if (!op.sendAsset.isNative()) {
      throw new Error('Expected native XLM sendAsset on XLM path payment');
    }
    if (
      !(op.destAsset instanceof Asset) ||
      op.destAsset.getCode() !== expectedCode ||
      op.destAsset.getIssuer() !== expectedIssuer
    ) {
      throw new Error('Path payment destination asset does not match Circle Testnet USDC');
    }
    if (op.destination !== order.depositAddress) {
      throw new Error(
        `Destination mismatch: expected ${order.depositAddress}, got ${op.destination}`,
      );
    }
    const destStroops = parseDecimalToMinorUnits(op.destAmount, STELLAR_DECIMALS);
    if (destStroops !== expectedBaseUnits) {
      throw new Error(
        `XDR destAmount mismatch: expected ${expectedBaseUnits.toString()}, got ${destStroops.toString()}`,
      );
    }
    if (order.sendMax) {
      const xdrSendMax = parseDecimalToMinorUnits(op.sendMax, STELLAR_DECIMALS);
      const orderSendMax = parseDecimalToMinorUnits(order.sendMax, STELLAR_DECIMALS);
      if (xdrSendMax > orderSendMax) {
        throw new Error(
          `XDR sendMax (${op.sendMax}) exceeds order sendMax (${order.sendMax})`,
        );
      }
    }

    return {
      tx: parsed,
      networkPassphrase: parsed.networkPassphrase,
      source: parsed.source,
      destination: op.destination,
      operationType: 'pathPaymentStrictReceive',
      assetCode: expectedCode,
      assetIssuer: expectedIssuer,
      amountStroops: destStroops,
      memo: decodedMemo,
      maxTime,
      feeStroops,
    };
  }

  return verifyStellarDepositXdr({
    xdr: order.encodedTransaction,
    expectedFromAddress,
    expectedDestinationAddress: order.depositAddress,
    expectedAmountUsdc: order.settlementAmount,
    expectedMemo: order.memo,
    nowSeconds,
  });
}

/**
 * Ensures a Stellar Testnet account exists (Friendbot if missing) and has a
 * Circle Testnet USDC trustline. Used for CLI test recipients and setup scripts.
 */
export async function ensureTestnetAccountAndUsdcTrustline(
  signer: Keypair,
  horizonUrl: string = STELLAR_TESTNET_HORIZON_DEFAULT,
): Promise<{ address: string; friendbotFunded: boolean; trustlineTxHash?: string }> {
  const address = signer.publicKey();
  const initial = await checkTestnetWalletReadiness({ address, horizonUrl });
  let friendbotFunded = false;
  if (!initial.accountExists) {
    await fundAccountWithFriendbot(address);
    friendbotFunded = true;
  }

  const afterFund = friendbotFunded
    ? await checkTestnetWalletReadiness({ address, horizonUrl })
    : initial;
  if (afterFund.hasUsdcTrustline) {
    return { address, friendbotFunded };
  }

  const server = createTestnetHorizonServer(horizonUrl);
  const account = await server.loadAccount(address);
  const tx = new TransactionBuilder(account, {
    fee: BASE_FEE,
    networkPassphrase: Networks.TESTNET,
  })
    .addOperation(
      Operation.changeTrust({
        asset: circleTestnetUsdcAsset(),
      }),
    )
    .setTimeout(60)
    .build();
  tx.sign(signer);
  const submitted = await server.submitTransaction(tx);
  return {
    address,
    friendbotFunded,
    trustlineTxHash: submitted.hash,
  };
}

/** Submits a signed base64 XDR or Transaction object to Stellar Testnet Horizon. */
export async function submitSignedXdrToTestnet(
  signedXdrOrTx: string | Transaction,
  horizonUrl: string = STELLAR_TESTNET_HORIZON_DEFAULT,
): Promise<{ hash: string; ledger?: number }> {
  const server = createTestnetHorizonServer(horizonUrl);
  const tx =
    typeof signedXdrOrTx === 'string'
      ? TransactionBuilder.fromXDR(signedXdrOrTx, Networks.TESTNET)
      : signedXdrOrTx;

  if (!(tx instanceof Transaction)) {
    throw new Error('Expected a standard Stellar Transaction');
  }

  const res = await server.submitTransaction(tx);
  return {
    hash: res.hash,
    ledger: res.ledger,
  };
}
