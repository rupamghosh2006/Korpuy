import { Keypair, Networks, StrKey, Transaction, TransactionBuilder } from '@stellar/stellar-sdk';

import { STELLAR_TESTNET_HORIZON_DEFAULT } from './env';
import { STELLAR_TESTNET_USDC_CODE, STELLAR_TESTNET_USDC_ISSUER } from './gaian';
import { parseDecimalToMinorUnits } from './money';
import { createTestnetHorizonServer, verifyStellarDepositXdr } from './stellar';

const STELLAR_DECIMALS = 7;

function extractXdrBytes(field: unknown): Uint8Array {
  if (field instanceof Uint8Array) return field;
  if (typeof field === 'function') return extractXdrBytes((field as () => unknown)());
  if (field && typeof field === 'object' && 'value' in field) {
    return extractXdrBytes((field as { value: unknown }).value);
  }
  throw new Error('Unexpected XDR signature byte field format');
}

/**
 * Verifies cryptographic wallet ownership & exact transaction contents from a signed XDR
 * on Stellar Testnet (checking Ed25519 signature + source + destination + Circle USDC + amount + memo).
 */
export function verifySignedDepositXdrOwnership(params: {
  signedXdr: string;
  expectedSourceAddress: string;
  expectedDestinationAddress: string;
  expectedAmountUsdc: string;
  expectedMemo: string;
  nowSeconds?: number | undefined;
}): { tx: Transaction; hash: string } {
  const verified = verifyStellarDepositXdr({
    xdr: params.signedXdr,
    expectedFromAddress: params.expectedSourceAddress,
    expectedDestinationAddress: params.expectedDestinationAddress,
    expectedAmountUsdc: params.expectedAmountUsdc,
    expectedMemo: params.expectedMemo,
    nowSeconds: params.nowSeconds,
  });

  if (verified.tx.signatures.length === 0) {
    throw new Error('Signed XDR contains no signatures');
  }

  const keypair = StrKey.decodeEd25519PublicKey(params.expectedSourceAddress);
  const hintBytes = keypair.subarray(keypair.length - 4);
  const txHash = verified.tx.hash();

  // Verify at least one decorated signature validates against the payer public key
  const payerKp = Keypair.fromPublicKey(params.expectedSourceAddress);
  const hasValidSig = verified.tx.signatures.some((sig) => {
    const rawSig = sig as unknown as { hint?: unknown; signature?: unknown };
    const hint = extractXdrBytes(rawSig.hint);
    if (hint.length === 4 && !Buffer.from(hint).equals(Buffer.from(hintBytes))) {
      return false;
    }
    const sigBytes = Buffer.from(extractXdrBytes(rawSig.signature));
    return payerKp.verify(txHash, sigBytes);
  });

  if (!hasValidSig) {
    throw new Error(`Signed XDR signature does not belong to payer wallet ${params.expectedSourceAddress}`);
  }

  return { tx: verified.tx, hash: Buffer.from(txHash).toString('hex') };
}

/**
 * Fetches a confirmed Stellar Testnet transaction by hash from Horizon and verifies
 * that it succeeded, came from `expectedSourceAddress`, carries `expectedMemo`, and
 * contains the exact Circle Testnet USDC payment to `expectedDestinationAddress`.
 */
export async function verifySubmittedHorizonDepositTx(params: {
  txHash: string;
  expectedSourceAddress: string;
  expectedDestinationAddress: string;
  expectedAmountUsdc: string;
  expectedMemo: string;
  horizonUrl?: string | undefined;
}): Promise<{ hash: string; ledger: number }> {
  const hash = params.txHash.trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(hash)) {
    throw new Error('Invalid Stellar transaction hash format');
  }

  const server = createTestnetHorizonServer(params.horizonUrl ?? STELLAR_TESTNET_HORIZON_DEFAULT);

  const txRecord = await (async () => {
    try {
      return await server.transactions().transaction(hash).call();
    } catch (err) {
      const status = (err as { response?: { status?: number } } | null)?.response?.status;
      if (status === 404) {
        throw new Error('Transaction hash was not found on Stellar Testnet yet. Retry in a few seconds.');
      }
      throw err;
    }
  })();

  if (!txRecord.successful) {
    throw new Error(`Stellar transaction ${hash} failed on-chain`);
  }

  if (txRecord.source_account !== params.expectedSourceAddress) {
    throw new Error(
      `Wallet ownership mismatch: transaction source ${txRecord.source_account} does not match reserved payer ${params.expectedSourceAddress}`,
    );
  }

  if (txRecord.memo_type !== 'text' || txRecord.memo !== params.expectedMemo) {
    throw new Error(
      `Transaction memo mismatch: expected "${params.expectedMemo}", got "${String(txRecord.memo ?? '')}"`,
    );
  }

  // Also parse envelope XDR to check operation fields strictly without relying on loose indexing
  const parsedTx = TransactionBuilder.fromXDR(txRecord.envelope_xdr, Networks.TESTNET);
  if (!(parsedTx instanceof Transaction) || parsedTx.operations.length !== 1) {
    throw new Error('Expected single-operation transaction envelope on Horizon');
  }

  const ops = await server.operations().forTransaction(hash).limit(5).call();
  if (ops.records.length !== 1) {
    throw new Error(`Expected 1 Horizon operation for tx ${hash}, found ${ops.records.length}`);
  }

  const op = ops.records[0]!;
  if (op.type !== 'payment') {
    throw new Error(`Expected payment operation on Horizon, got "${op.type}"`);
  }

  const payOp = op as unknown as {
    from: string;
    to: string;
    asset_type: string;
    asset_code?: string;
    asset_issuer?: string;
    amount: string;
  };

  if (payOp.from !== params.expectedSourceAddress) {
    throw new Error(`Horizon payment sender mismatch: ${payOp.from}`);
  }
  if (payOp.to !== params.expectedDestinationAddress) {
    throw new Error(
      `Horizon payment recipient mismatch: expected ${params.expectedDestinationAddress}, got ${payOp.to}`,
    );
  }
  if (
    payOp.asset_code !== STELLAR_TESTNET_USDC_CODE ||
    payOp.asset_issuer !== STELLAR_TESTNET_USDC_ISSUER
  ) {
    throw new Error(
      `Horizon payment asset mismatch: expected Circle Testnet USDC, got ${String(payOp.asset_code)}:${String(payOp.asset_issuer)}`,
    );
  }

  const expectedStroops = parseDecimalToMinorUnits(params.expectedAmountUsdc, STELLAR_DECIMALS);
  const actualStroops = parseDecimalToMinorUnits(payOp.amount, STELLAR_DECIMALS);
  if (actualStroops !== expectedStroops) {
    throw new Error(
      `Horizon payment amount mismatch: expected ${expectedStroops.toString()} stroops, got ${actualStroops.toString()}`,
    );
  }

  return {
    hash,
    ledger: txRecord.ledger_attr,
  };
}
