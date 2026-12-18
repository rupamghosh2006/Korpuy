import crypto from 'node:crypto';
import { StrKey } from '@stellar/stellar-sdk';
import { and, desc, eq, ne, or } from 'drizzle-orm';

import { getDb } from '@/db';
import { bills, payments, type BillStatus, type PaymentStatus } from '@/db/schema';
import {
  billMinorToUsdcString,
  billMinorToUsdcStroops,
  summarizeBillPayments,
  validateShareReservationAmount,
} from './bill-math';
import { loadFystackServerConfig, loadGaianServerConfig } from './env';
import { FystackClient } from './fystack';
import { KorpuyGaianClient } from './gaian';
import {
  verifySignedDepositXdrOwnership,
  verifySubmittedHorizonDepositTx,
} from './horizon-verify';
import { formatMinorUnits, getCurrencyDecimals, majorAmountToMinorUnits, parseDecimalToMinorUnits } from './money';
import { parsePaymentQrLocally } from './qr-parser';
import {
  evaluateReflectorMarketGuard,
  getReflectorTestnetRates,
  type ReflectorRatesSnapshot,
} from './reflector';
import {
  buildUnsignedStellarUsdcPaymentXdr,
  checkTestnetWalletReadiness,
  stellarExpertTestnetTxUrl,
  submitSignedXdrToTestnet,
  verifyStellarDepositXdr,
  type WalletReadiness,
} from './stellar';

const DEFAULT_WALLET_NAME = 'Korpuy Phase 1 Bridge Wallet';
const QUOTE_TTL_SECONDS = 120;
const MIN_RESUME_WINDOW_MS = 15_000;

interface CachedVault {
  walletId: string;
  depositAddress: string;
  usdcAssetId: string;
  networkId: string;
}

const globalVaultCache = globalThis as unknown as {
  korpuyFystackVault?: CachedVault;
};

export interface PublicPaymentItem {
  id: string;
  payerName: string;
  payerAddress: string;
  amountMinor: string;
  amountFormatted: string;
  usdcAmount: string;
  status: PaymentStatus;
  memo: string;
  txHash: string | null;
  depositExplorerUrl: string | null;
  payoutTxHash: string | null;
  payoutExplorerUrl: string | null;
  orderId: string | null;
  errorMessage: string | null;
  expiresAt: string;
  createdAt: string;
}

export interface QrRailMetadata {
  format: 'emvco' | 'stellar_sep0007' | 'korpuy';
  label: string;
  country: string;
  currency: string;
  hasFixedAmount: boolean;
}

export function summarizeQrRail(qrString: string | null | undefined): QrRailMetadata | null {
  if (!qrString) return null;
  const parsed = parsePaymentQrLocally(qrString);
  if (parsed.format === 'unknown') return null;

  let label = 'Merchant QR';
  if (parsed.format === 'emvco') {
    if (parsed.country === 'VN') label = 'VietQR (EMVCo)';
    else if (parsed.country === 'PH') label = 'QR Ph (EMVCo)';
    else if (parsed.country === 'BR') label = 'PIX (EMVCo)';
    else label = 'EMVCo QR';
  } else if (parsed.format === 'stellar_sep0007') {
    label = 'Stellar SEP-0007';
  }

  return {
    format: parsed.format,
    label,
    country: parsed.country,
    currency: parsed.currency,
    hasFixedAmount: parsed.hasFixedAmount,
  };
}

export interface PublicBillDetail {
  id: string;
  token: string;
  title: string;
  note: string | null;
  merchantName: string;
  merchantAddress: string;
  country: string;
  currency: string;
  totalMinor: string;
  totalFormatted: string;
  targetShares: number;
  depositAddress: string;
  status: BillStatus;
  createdAt: string;
  qrRail?: QrRailMetadata | null | undefined;
  completedMinor: string;
  completedFormatted: string;
  reservedMinor: string;
  reservedFormatted: string;
  remainingMinor: string;
  remainingFormatted: string;
  percentCompleted: number;
  percentCommitted: number;
  payments: PublicPaymentItem[];
}

export class KorpuyAppError extends Error {
  readonly statusCode: number;
  readonly details?: Record<string, unknown> | undefined;

  constructor(message: string, statusCode = 400, details?: Record<string, unknown>) {
    super(message);
    this.name = 'KorpuyAppError';
    this.statusCode = statusCode;
    this.details = details;
  }
}

export async function resolveFystackEscrowVault(): Promise<CachedVault & { fystack: FystackClient }> {
  const cfg = loadFystackServerConfig(process.env);
  const fystack = new FystackClient(cfg);

  if (globalVaultCache.korpuyFystackVault) {
    return { ...globalVaultCache.korpuyFystackVault, fystack };
  }

  const ids = await fystack.resolveStellarTestnetIds();
  let walletId = (process.env.FYSTACK_WALLET_ID ?? '').trim();

  if (!walletId) {
    const wallets = await fystack.listWallets({ limit: 50 });
    const match =
      wallets.find((w) => w.name === DEFAULT_WALLET_NAME) ??
      wallets.find((w) => w.name.toLowerCase().includes('korpuy'));
    if (!match) {
      throw new KorpuyAppError(
        'No Fystack Stellar Testnet escrow wallet configured. Run npm run phase1:proof or set FYSTACK_WALLET_ID in .env.local.',
        503,
      );
    }
    walletId = match.id;
  }

  const dep = await fystack.getDepositAddress(walletId, ids.usdcAssetId);
  if (!StrKey.isValidEd25519PublicKey(dep.address)) {
    throw new KorpuyAppError('Fystack escrow deposit address is not a valid Stellar public key', 502);
  }

  const cached: CachedVault = {
    walletId,
    depositAddress: dep.address,
    usdcAssetId: ids.usdcAssetId,
    networkId: ids.networkId,
  };
  globalVaultCache.korpuyFystackVault = cached;
  return { ...cached, fystack };
}

function serializePayment(
  row: {
    id: string;
    payerName: string;
    payerAddress: string;
    amountMinor: bigint;
    usdcAmount: string;
    memo: string;
    txHash: string | null;
    payoutTxHash: string | null;
    orderId: string | null;
    status: PaymentStatus;
    errorMessage: string | null;
    expiresAt: Date;
    createdAt: Date;
  },
  currency: string,
): PublicPaymentItem {
  const decimals = getCurrencyDecimals(currency);
  return {
    id: row.id,
    payerName: row.payerName,
    payerAddress: row.payerAddress,
    amountMinor: row.amountMinor.toString(),
    amountFormatted: formatMinorUnits(row.amountMinor, decimals),
    usdcAmount: row.usdcAmount,
    status: row.status,
    memo: row.memo,
    txHash: row.txHash,
    depositExplorerUrl: row.txHash ? stellarExpertTestnetTxUrl(row.txHash) : null,
    payoutTxHash: row.payoutTxHash,
    payoutExplorerUrl: row.payoutTxHash ? stellarExpertTestnetTxUrl(row.payoutTxHash) : null,
    orderId: row.orderId,
    errorMessage: row.errorMessage,
    expiresAt: row.expiresAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
  };
}

export async function createBill(input: {
  title: string;
  note?: string | undefined;
  qrString?: string | undefined;
  merchantName: string;
  merchantAddress: string;
  country: string;
  currency: 'USD' | 'VND' | 'PHP';
  totalMajor: string;
  targetShares: number;
}): Promise<{ token: string; id: string }> {
  if (!StrKey.isValidEd25519PublicKey(input.merchantAddress)) {
    throw new KorpuyAppError('Merchant address must be a valid Stellar Testnet G... public key', 400);
  }

  const totalMinor = majorAmountToMinorUnits(input.totalMajor, input.currency);
  if (totalMinor <= 0n) {
    throw new KorpuyAppError('Total bill amount must be greater than zero', 400);
  }
  const usdcStroops = billMinorToUsdcStroops(totalMinor, input.currency);
  if (usdcStroops < 1_000_000n) {
    throw new KorpuyAppError('Minimum bill total is 0.10 USDC equivalent', 400);
  }

  // Verify merchant Stellar Testnet account exists and can receive Circle USDC
  const merchantReadiness = await checkTestnetWalletReadiness({
    address: input.merchantAddress,
    horizonUrl: process.env.STELLAR_HORIZON_URL,
  });
  if (!merchantReadiness.accountExists || !merchantReadiness.hasUsdcTrustline) {
    throw new KorpuyAppError(
      `Merchant Stellar Testnet wallet ${input.merchantAddress} cannot receive Circle Testnet USDC yet.`,
      400,
      { readiness: merchantReadiness },
    );
  }

  const vault = await resolveFystackEscrowVault();
  const token = crypto.randomBytes(18).toString('base64url');
  const db = getDb();

  const [created] = await db
    .insert(bills)
    .values({
      token,
      title: input.title,
      note: input.note ?? null,
      qrString: input.qrString ?? null,
      merchantName: input.merchantName,
      merchantAddress: input.merchantAddress,
      fystackWalletId: vault.walletId,
      depositAddress: vault.depositAddress,
      country: input.country,
      currency: input.currency,
      totalMinor,
      targetShares: input.targetShares,
      status: 'open',
    })
    .returning({ id: bills.id, token: bills.token });

  if (!created) {
    throw new KorpuyAppError('Failed to persist bill', 500);
  }
  return created;
}

export async function getBillByToken(token: string): Promise<PublicBillDetail | null> {
  const db = getDb();
  const [bill] = await db
    .select({
      id: bills.id,
      token: bills.token,
      title: bills.title,
      note: bills.note,
      qrString: bills.qrString,
      merchantName: bills.merchantName,
      merchantAddress: bills.merchantAddress,
      country: bills.country,
      currency: bills.currency,
      totalMinor: bills.totalMinor,
      targetShares: bills.targetShares,
      depositAddress: bills.depositAddress,
      status: bills.status,
      createdAt: bills.createdAt,
    })
    .from(bills)
    .where(eq(bills.token, token))
    .limit(1);

  if (!bill) return null;

  const paymentRows = await db
    .select({
      id: payments.id,
      payerName: payments.payerName,
      payerAddress: payments.payerAddress,
      amountMinor: payments.amountMinor,
      usdcAmount: payments.usdcAmount,
      memo: payments.memo,
      txHash: payments.txHash,
      payoutTxHash: payments.payoutTxHash,
      orderId: payments.orderId,
      status: payments.status,
      errorMessage: payments.errorMessage,
      expiresAt: payments.expiresAt,
      createdAt: payments.createdAt,
    })
    .from(payments)
    .where(eq(payments.billId, bill.id))
    .orderBy(desc(payments.createdAt))
    .limit(100);

  const summary = summarizeBillPayments(bill.totalMinor, paymentRows);
  const decimals = getCurrencyDecimals(bill.currency);

  return {
    id: bill.id,
    token: bill.token,
    title: bill.title,
    note: bill.note,
    merchantName: bill.merchantName,
    merchantAddress: bill.merchantAddress,
    country: bill.country,
    currency: bill.currency,
    totalMinor: bill.totalMinor.toString(),
    totalFormatted: formatMinorUnits(bill.totalMinor, decimals),
    targetShares: bill.targetShares,
    depositAddress: bill.depositAddress,
    status: bill.status,
    createdAt: bill.createdAt.toISOString(),
    qrRail: summarizeQrRail(bill.qrString),
    completedMinor: summary.completedMinor.toString(),
    completedFormatted: formatMinorUnits(summary.completedMinor, decimals),
    reservedMinor: (summary.pendingOutcomeMinor + summary.activeReservedMinor).toString(),
    reservedFormatted: formatMinorUnits(
      summary.pendingOutcomeMinor + summary.activeReservedMinor,
      decimals,
    ),
    remainingMinor: summary.remainingMinor.toString(),
    remainingFormatted: formatMinorUnits(summary.remainingMinor, decimals),
    percentCompleted: summary.percentCompleted,
    percentCommitted: summary.percentCommitted,
    payments: paymentRows.map((p) => serializePayment(p, bill.currency)),
  };
}

export async function listRecentBills(limit = 12): Promise<PublicBillDetail[]> {
  const db = getDb();
  const rows = await db
    .select({
      id: bills.id,
      token: bills.token,
      title: bills.title,
      note: bills.note,
      merchantName: bills.merchantName,
      merchantAddress: bills.merchantAddress,
      country: bills.country,
      currency: bills.currency,
      totalMinor: bills.totalMinor,
      targetShares: bills.targetShares,
      depositAddress: bills.depositAddress,
      status: bills.status,
      createdAt: bills.createdAt,
    })
    .from(bills)
    .orderBy(desc(bills.createdAt))
    .limit(limit);

  const results: PublicBillDetail[] = [];
  for (const bill of rows) {
    const paymentRows = await db
      .select({
        id: payments.id,
        payerName: payments.payerName,
        payerAddress: payments.payerAddress,
        amountMinor: payments.amountMinor,
        usdcAmount: payments.usdcAmount,
        memo: payments.memo,
        txHash: payments.txHash,
        payoutTxHash: payments.payoutTxHash,
        orderId: payments.orderId,
        status: payments.status,
        errorMessage: payments.errorMessage,
        expiresAt: payments.expiresAt,
        createdAt: payments.createdAt,
      })
      .from(payments)
      .where(eq(payments.billId, bill.id))
      .orderBy(desc(payments.createdAt))
      .limit(100);

    const summary = summarizeBillPayments(bill.totalMinor, paymentRows);
    const decimals = getCurrencyDecimals(bill.currency);
    results.push({
      id: bill.id,
      token: bill.token,
      title: bill.title,
      note: bill.note,
      merchantName: bill.merchantName,
      merchantAddress: bill.merchantAddress,
      country: bill.country,
      currency: bill.currency,
      totalMinor: bill.totalMinor.toString(),
      totalFormatted: formatMinorUnits(bill.totalMinor, decimals),
      targetShares: bill.targetShares,
      depositAddress: bill.depositAddress,
      status: bill.status,
      createdAt: bill.createdAt.toISOString(),
      completedMinor: summary.completedMinor.toString(),
      completedFormatted: formatMinorUnits(summary.completedMinor, decimals),
      reservedMinor: (summary.pendingOutcomeMinor + summary.activeReservedMinor).toString(),
      reservedFormatted: formatMinorUnits(
        summary.pendingOutcomeMinor + summary.activeReservedMinor,
        decimals,
      ),
      remainingMinor: summary.remainingMinor.toString(),
      remainingFormatted: formatMinorUnits(summary.remainingMinor, decimals),
      percentCompleted: summary.percentCompleted,
      percentCommitted: summary.percentCommitted,
      payments: paymentRows.map((p) => serializePayment(p, bill.currency)),
    });
  }
  return results;
}

export interface ReservePaymentResult {
  paymentId: string;
  resumed: boolean;
  status: PaymentStatus;
  payerName: string;
  payerAddress: string;
  amountMinor: string;
  amountFormatted: string;
  usdcAmount: string;
  depositAddress: string;
  memo: string;
  unsignedXdr: string | null;
  txHash: string | null;
  expiresAt: string;
  reflector?: ReflectorRatesSnapshot | undefined;
}

export interface ReserveAndBuildPaymentDeps {
  getReflectorRates?: () => Promise<ReflectorRatesSnapshot>;
}

/**
 * Verifies live Reflector SEP-40 USDC peg bounds before locking/returning a payment quote;
 * invokes `onBlocked` (to release the reservation) and throws HTTP 422 if outside threshold.
 */
export async function assertReflectorWithinMarketThreshold(params?: {
  getReflectorRates?: () => Promise<ReflectorRatesSnapshot>;
  onBlocked?: (reason: string) => Promise<void>;
}): Promise<ReflectorRatesSnapshot> {
  const fetchRates = params?.getReflectorRates ?? (() => getReflectorTestnetRates());
  const snapshot = await fetchRates();
  const guard = evaluateReflectorMarketGuard(snapshot);
  if (!guard.ok) {
    if (params?.onBlocked) {
      await params.onBlocked(guard.reason);
    }
    throw new KorpuyAppError(guard.reason, 422, {
      code: 'REFLECTOR_SPREAD_EXCEEDED',
      reflector: snapshot,
    });
  }
  return snapshot;
}

/**
 * Locks the bill row in Postgres, reserves the payer's share against completed + active
 * reservations, enforces the Reflector SEP-40 peg threshold, and builds a verified Testnet
 * USDC deposit XDR with safe refresh resume.
 */
export async function reserveAndBuildPayment(
  input: {
    billToken: string;
    payerName: string;
    payerAddress: string;
    amountMajor: string;
    resumePaymentId?: string | undefined;
  },
  deps?: ReserveAndBuildPaymentDeps,
): Promise<ReservePaymentResult> {
  if (!StrKey.isValidEd25519PublicKey(input.payerAddress)) {
    throw new KorpuyAppError('Connected Stellar address is invalid', 400);
  }

  const db = getDb();
  const now = new Date();

  const locked = await db.transaction(async (tx) => {
    const [bill] = await tx
      .select({
        id: bills.id,
        token: bills.token,
        currency: bills.currency,
        totalMinor: bills.totalMinor,
        depositAddress: bills.depositAddress,
        status: bills.status,
      })
      .from(bills)
      .where(eq(bills.token, input.billToken))
      .for('update');

    if (!bill) {
      throw new KorpuyAppError('Bill not found', 404);
    }
    if (bill.status !== 'open') {
      throw new KorpuyAppError(`Bill is ${bill.status} and cannot accept new shares`, 409);
    }

    const existing = await tx
      .select({
        id: payments.id,
        payerName: payments.payerName,
        payerAddress: payments.payerAddress,
        amountMinor: payments.amountMinor,
        usdcAmount: payments.usdcAmount,
        memo: payments.memo,
        unsignedXdr: payments.unsignedXdr,
        txHash: payments.txHash,
        status: payments.status,
        expiresAt: payments.expiresAt,
      })
      .from(payments)
      .where(eq(payments.billId, bill.id))
      .orderBy(desc(payments.createdAt));

    // Guardrail: keep reservation & resume if this wallet already submitted an in-flight tx
    const inFlightForWallet = existing.find(
      (p) =>
        p.payerAddress === input.payerAddress &&
        (p.status === 'submitted' || p.status === 'processing'),
    );
    if (inFlightForWallet) {
      return { kind: 'resume_inflight' as const, bill, payment: inFlightForWallet };
    }

    // Resume an active unsigned reservation for the requested paymentId (or same wallet + amount)
    const shareMinor = majorAmountToMinorUnits(input.amountMajor, bill.currency);
    const activeUnsigned = existing.find(
      (p) =>
        p.payerAddress === input.payerAddress &&
        p.status === 'awaiting_signature' &&
        p.expiresAt.getTime() > now.getTime() + MIN_RESUME_WINDOW_MS &&
        p.unsignedXdr &&
        (input.resumePaymentId ? p.id === input.resumePaymentId : p.amountMinor === shareMinor),
    );
    if (activeUnsigned) {
      return { kind: 'resume_unsigned' as const, bill, payment: activeUnsigned };
    }

    // Cleanly mark any stale unsigned reservations on this bill as expired before accounting
    const staleIds = existing
      .filter(
        (p) =>
          (p.status === 'reserved' || p.status === 'awaiting_signature') &&
          p.expiresAt.getTime() <= now.getTime(),
      )
      .map((p) => p.id);

    for (const staleId of staleIds) {
      await tx
        .update(payments)
        .set({ status: 'expired', updatedAt: new Date() })
        .where(
          and(
            eq(payments.id, staleId),
            or(eq(payments.status, 'reserved'), eq(payments.status, 'awaiting_signature')),
          ),
        );
    }

    const activeSummaryRows = existing.filter((p) => !staleIds.includes(p.id));
    const summary = summarizeBillPayments(bill.totalMinor, activeSummaryRows, now);
    try {
      validateShareReservationAmount({
        shareMinor,
        remainingMinor: summary.remainingMinor,
        currency: bill.currency,
      });
    } catch (err) {
      throw new KorpuyAppError(err instanceof Error ? err.message : 'Invalid share amount', 409);
    }

    const usdcAmount = billMinorToUsdcString(shareMinor, bill.currency);
    const memo = `kp_${crypto.randomBytes(6).toString('hex')}`;
    const quoteId = `fystack_usd_${crypto.randomUUID().slice(0, 12)}`;
    const expiresAt = new Date(Date.now() + QUOTE_TTL_SECONDS * 1000);

    const [inserted] = await tx
      .insert(payments)
      .values({
        billId: bill.id,
        payerName: input.payerName,
        payerAddress: input.payerAddress,
        amountMinor: shareMinor,
        usdcAmount,
        quoteId,
        memo,
        status: 'reserved',
        expiresAt,
      })
      .returning({
        id: payments.id,
        payerName: payments.payerName,
        payerAddress: payments.payerAddress,
        amountMinor: payments.amountMinor,
        usdcAmount: payments.usdcAmount,
        memo: payments.memo,
        expiresAt: payments.expiresAt,
      });

    if (!inserted) {
      throw new KorpuyAppError('Could not create payment reservation', 500);
    }

    return { kind: 'created' as const, bill, payment: inserted };
  });

  const decimals = getCurrencyDecimals(locked.bill.currency);

  if (locked.kind === 'resume_inflight') {
    return {
      paymentId: locked.payment.id,
      resumed: true,
      status: locked.payment.status,
      payerName: locked.payment.payerName,
      payerAddress: locked.payment.payerAddress,
      amountMinor: locked.payment.amountMinor.toString(),
      amountFormatted: formatMinorUnits(locked.payment.amountMinor, decimals),
      usdcAmount: locked.payment.usdcAmount,
      depositAddress: locked.bill.depositAddress,
      memo: locked.payment.memo,
      unsignedXdr: null,
      txHash: locked.payment.txHash,
      expiresAt: locked.payment.expiresAt.toISOString(),
    };
  }

  try {
    const reflectorSnap = await assertReflectorWithinMarketThreshold({
      ...(deps?.getReflectorRates ? { getReflectorRates: deps.getReflectorRates } : {}),
      onBlocked: async (reason) => {
        await db
          .update(payments)
          .set({ status: 'failed', errorMessage: reason, updatedAt: new Date() })
          .where(eq(payments.id, locked.payment.id));
      },
    });

    if (locked.kind === 'resume_unsigned') {
      return {
        paymentId: locked.payment.id,
        resumed: true,
        status: 'awaiting_signature',
        payerName: locked.payment.payerName,
        payerAddress: locked.payment.payerAddress,
        amountMinor: locked.payment.amountMinor.toString(),
        amountFormatted: formatMinorUnits(locked.payment.amountMinor, decimals),
        usdcAmount: locked.payment.usdcAmount,
        depositAddress: locked.bill.depositAddress,
        memo: locked.payment.memo,
        unsignedXdr: locked.payment.unsignedXdr,
        txHash: null,
        expiresAt: locked.payment.expiresAt.toISOString(),
        reflector: reflectorSnap,
      };
    }

    // Check readiness & build XDR outside Postgres lock
    const readiness: WalletReadiness = await checkTestnetWalletReadiness({
      address: input.payerAddress,
      requiredUsdc: locked.payment.usdcAmount,
      sourceAsset: 'USDC',
      horizonUrl: process.env.STELLAR_HORIZON_URL,
    });
    if (!readiness.isReady) {
      await db
        .update(payments)
        .set({
          status: 'failed',
          errorMessage: readiness.missingItems.join('; '),
          updatedAt: new Date(),
        })
        .where(eq(payments.id, locked.payment.id));
      throw new KorpuyAppError(
        'Your Stellar Testnet wallet is missing prerequisites before signing.',
        400,
        { readiness },
      );
    }

    const built = await buildUnsignedStellarUsdcPaymentXdr({
      sourceAddress: input.payerAddress,
      destinationAddress: locked.bill.depositAddress,
      amountUsdc: locked.payment.usdcAmount,
      memo: locked.payment.memo,
      timeBoundsSeconds: QUOTE_TTL_SECONDS,
      horizonUrl: process.env.STELLAR_HORIZON_URL,
    });

    verifyStellarDepositXdr({
      xdr: built.xdr,
      expectedFromAddress: input.payerAddress,
      expectedDestinationAddress: locked.bill.depositAddress,
      expectedAmountUsdc: locked.payment.usdcAmount,
      expectedMemo: locked.payment.memo,
    });

    const newExpiry = new Date(built.maxTime * 1000);
    await db
      .update(payments)
      .set({
        status: 'awaiting_signature',
        unsignedXdr: built.xdr,
        expiresAt: newExpiry,
        updatedAt: new Date(),
      })
      .where(eq(payments.id, locked.payment.id));

    return {
      paymentId: locked.payment.id,
      resumed: false,
      status: 'awaiting_signature',
      payerName: locked.payment.payerName,
      payerAddress: locked.payment.payerAddress,
      amountMinor: locked.payment.amountMinor.toString(),
      amountFormatted: formatMinorUnits(locked.payment.amountMinor, decimals),
      usdcAmount: locked.payment.usdcAmount,
      depositAddress: locked.bill.depositAddress,
      memo: locked.payment.memo,
      unsignedXdr: built.xdr,
      txHash: null,
      expiresAt: newExpiry.toISOString(),
      reflector: reflectorSnap,
    };
  } catch (err) {
    if (err instanceof KorpuyAppError) throw err;
    const msg = err instanceof Error ? err.message : 'Failed to construct Stellar XDR';
    await db
      .update(payments)
      .set({ status: 'failed', errorMessage: msg, updatedAt: new Date() })
      .where(eq(payments.id, locked.payment.id));
    throw new KorpuyAppError(msg, 500);
  }
}

export async function recordSubmittedPayment(input: {
  paymentId: string;
  payerAddress: string;
  txHash?: string | undefined;
  signedXdr?: string | undefined;
}): Promise<ReturnType<typeof getPaymentStatusWithSync>> {
  const db = getDb();
  const [row] = await db
    .select({
      id: payments.id,
      billId: payments.billId,
      payerAddress: payments.payerAddress,
      usdcAmount: payments.usdcAmount,
      memo: payments.memo,
      txHash: payments.txHash,
      status: payments.status,
      depositAddress: bills.depositAddress,
    })
    .from(payments)
    .innerJoin(bills, eq(payments.billId, bills.id))
    .where(eq(payments.id, input.paymentId))
    .limit(1);

  if (!row) {
    throw new KorpuyAppError('Payment not found', 404);
  }
  if (row.payerAddress !== input.payerAddress) {
    throw new KorpuyAppError('Wallet address does not own this payment reservation', 403);
  }

  let confirmedHash = row.txHash;

  if (!confirmedHash) {
    if (input.signedXdr) {
      const verifiedSig = verifySignedDepositXdrOwnership({
        signedXdr: input.signedXdr,
        expectedSourceAddress: row.payerAddress,
        expectedDestinationAddress: row.depositAddress,
        expectedAmountUsdc: row.usdcAmount,
        expectedMemo: row.memo,
      });
      const submitted = await submitSignedXdrToTestnet(
        verifiedSig.tx,
        process.env.STELLAR_HORIZON_URL,
      );
      confirmedHash = submitted.hash;
    } else if (input.txHash) {
      const verifiedHorizon = await verifySubmittedHorizonDepositTx({
        txHash: input.txHash,
        expectedSourceAddress: row.payerAddress,
        expectedDestinationAddress: row.depositAddress,
        expectedAmountUsdc: row.usdcAmount,
        expectedMemo: row.memo,
        horizonUrl: process.env.STELLAR_HORIZON_URL,
      });
      confirmedHash = verifiedHorizon.hash;
    } else {
      throw new KorpuyAppError('Provide either txHash or signedXdr', 400);
    }

    await db
      .update(payments)
      .set({
        txHash: confirmedHash,
        status: 'submitted',
        errorMessage: null,
        updatedAt: new Date(),
      })
      .where(and(eq(payments.id, row.id), ne(payments.status, 'completed')));
  } else if (input.txHash && input.txHash.trim().toLowerCase() !== confirmedHash.toLowerCase()) {
    throw new KorpuyAppError('A different transaction hash was already submitted for this payment', 409);
  }

  return getPaymentStatusWithSync(row.id);
}

export interface ReceiptDetail {
  id: string;
  billToken: string;
  billTitle: string;
  merchantName: string;
  merchantAddress: string;
  currency: string;
  amountMinor: string;
  amountFormatted: string;
  usdcAmount: string;
  payerName: string;
  payerAddress: string;
  memo: string;
  status: PaymentStatus;
  txHash: string | null;
  depositExplorerUrl: string | null;
  orderId: string | null;
  payoutTxHash: string | null;
  payoutExplorerUrl: string | null;
  fystackWithdrawalStatus: string | null;
  errorMessage: string | null;
  expiresAt: string;
  createdAt: string;
  updatedAt: string;
}

export async function getPaymentStatusWithSync(paymentId: string): Promise<ReceiptDetail | null> {
  const db = getDb();
  const [row] = await db
    .select({
      id: payments.id,
      billId: payments.billId,
      payerName: payments.payerName,
      payerAddress: payments.payerAddress,
      amountMinor: payments.amountMinor,
      usdcAmount: payments.usdcAmount,
      orderId: payments.orderId,
      idempotencyKey: payments.idempotencyKey,
      memo: payments.memo,
      txHash: payments.txHash,
      payoutTxHash: payments.payoutTxHash,
      status: payments.status,
      errorMessage: payments.errorMessage,
      expiresAt: payments.expiresAt,
      createdAt: payments.createdAt,
      updatedAt: payments.updatedAt,
      billToken: bills.token,
      billTitle: bills.title,
      qrString: bills.qrString,
      merchantName: bills.merchantName,
      merchantAddress: bills.merchantAddress,
      fystackWalletId: bills.fystackWalletId,
      country: bills.country,
      currency: bills.currency,
      totalMinor: bills.totalMinor,
    })
    .from(payments)
    .innerJoin(bills, eq(payments.billId, bills.id))
    .where(eq(payments.id, paymentId))
    .limit(1);

  if (!row) return null;

  let currentStatus: PaymentStatus = row.status;
  let currentOrderId = row.orderId;
  let currentPayoutTxHash = row.payoutTxHash;
  let currentError = row.errorMessage;
  let fystackWithdrawalStatus: string | null = null;

  // Expire untouched awaiting_signature reservations automatically once elapsed
  if (
    (currentStatus === 'reserved' || currentStatus === 'awaiting_signature') &&
    row.expiresAt.getTime() <= Date.now()
  ) {
    await db
      .update(payments)
      .set({ status: 'expired', updatedAt: new Date() })
      .where(and(eq(payments.id, row.id), eq(payments.status, currentStatus)));
    currentStatus = 'expired';
  }

  // Sync submitted deposit -> Fystack withdrawal payout
  if (currentStatus === 'submitted' && row.txHash && !currentOrderId) {
    const cfg = loadFystackServerConfig(process.env);
    const fystack = new FystackClient(cfg);
    const ids = await fystack.resolveStellarTestnetIds();

    const txs = await fystack.listWorkspaceTransactions({
      direction: 'in',
      assetId: ids.usdcAssetId,
      search: row.txHash,
      limit: 10,
    });
    const matched = txs.find((t) => t.tx_hash === row.txHash);
    const depositConfirmedInFystack =
      matched && (matched.status === 'confirmed' || matched.status === 'completed');

    const balances = depositConfirmedInFystack
      ? await fystack.getWalletBalances(row.fystackWalletId, {
          assetId: ids.usdcAssetId,
          networkId: ids.networkId,
        })
      : [];
    const balRow = balances.find((b) => b.asset_id === ids.usdcAssetId || b.symbol === 'USDC');
    const availableStroops = balRow
      ? parseDecimalToMinorUnits(balRow.available_balance, 7)
      : 0n;
    const neededStroops = parseDecimalToMinorUnits(row.usdcAmount, 7);

    if (depositConfirmedInFystack && availableStroops >= neededStroops) {
      // Conditionally claim payout creation in DB before calling Fystack
      const claimed = await db
        .update(payments)
        .set({ status: 'processing', updatedAt: new Date() })
        .where(and(eq(payments.id, row.id), eq(payments.status, 'submitted')))
        .returning({ id: payments.id });

      if (claimed.length > 0) {
        currentStatus = 'processing';
        try {
          let payoutRecipient = row.merchantAddress;
          let payoutAmountUsdc = row.usdcAmount;
          let payoutNotes = `Korpuy share ${row.id.slice(0, 8)} (memo ${row.memo})`;

          // Optional Gaian local QR payout routing when bill stores an EMVCo QR and Gaian API keys are configured
          const gaianUserId = process.env.GAIAN_USER_ID?.trim();
          if (
            row.qrString?.startsWith('000201') &&
            process.env.GAIAN_API_KEY?.trim() &&
            process.env.GAIAN_API_SECRET?.trim()
          ) {
            try {
              const gaian = new KorpuyGaianClient(loadGaianServerConfig(process.env));
              const majorAmt = Number(formatMinorUnits(row.amountMinor, getCurrencyDecimals(row.currency)));
              const gQuote = await gaian.quoteStellar({
                qrString: row.qrString,
                amount: majorAmt,
                country: row.country,
                fromAddress: row.payerAddress,
                ...(gaianUserId ? { userId: gaianUserId } : { walletAddress: row.payerAddress }),
              });
              const gOrder = await gaian.placeOrderStellar({
                quoteId: gQuote.quoteId,
                sourceAsset: 'USDC',
              });
              payoutRecipient = gOrder.depositAddress;
              payoutAmountUsdc = gOrder.settlementAmount;
              payoutNotes = `Korpuy Gaian ${gOrder.orderId} (${gOrder.memo ?? row.memo})`;
            } catch {
              // Gracefully fall back to direct Fystack MPC settlement if Gaian Sandbox fails or returns 5xx
            }
          }

          const wdRes = await fystack.requestWithdrawal({
            walletId: row.fystackWalletId,
            assetId: ids.usdcAssetId,
            amount: payoutAmountUsdc,
            recipientAddress: payoutRecipient,
            notes: payoutNotes,
            idempotencyKey: row.idempotencyKey,
          });
          currentOrderId = wdRes.withdrawal.id;
          fystackWithdrawalStatus = wdRes.withdrawal.status;
          await db
            .update(payments)
            .set({ orderId: currentOrderId, updatedAt: new Date() })
            .where(eq(payments.id, row.id));
        } catch (err) {
          // Revert back to submitted cleanly if requestWithdrawal transiently failed before getting an orderId
          const msg = err instanceof Error ? err.message : String(err);
          await db
            .update(payments)
            .set({ status: 'submitted', errorMessage: msg, updatedAt: new Date() })
            .where(eq(payments.id, row.id));
          currentStatus = 'submitted';
          currentError = msg;
        }
      }
    }
  }

  // Poll existing Fystack withdrawal payout until terminal status
  if (currentStatus === 'processing' && currentOrderId) {
    const cfg = loadFystackServerConfig(process.env);
    const fystack = new FystackClient(cfg);
    const wd = await fystack.getWithdrawalStatus(row.fystackWalletId, currentOrderId);
    fystackWithdrawalStatus = wd.status;

    if (wd.status === 'SUCCESS') {
      const payoutHash = wd.transaction?.tx_hash ?? wd.transaction?.hash ?? null;
      currentPayoutTxHash = payoutHash;
      currentStatus = 'completed';
      currentError = null;

      await db.transaction(async (tx) => {
        await tx
          .update(payments)
          .set({
            status: 'completed',
            payoutTxHash: payoutHash,
            errorMessage: null,
            updatedAt: new Date(),
          })
          .where(eq(payments.id, row.id));

        const allPayments = await tx
          .select({
            status: payments.status,
            amountMinor: payments.amountMinor,
            expiresAt: payments.expiresAt,
          })
          .from(payments)
          .where(eq(payments.billId, row.billId));

        const summary = summarizeBillPayments(row.totalMinor, allPayments);
        if (summary.completedMinor >= row.totalMinor) {
          await tx.update(bills).set({ status: 'complete' }).where(eq(bills.id, row.billId));
        }
      });
    } else if (['FAILED', 'CANCELLED', 'REJECTED', 'DENIED_BY_POLICY'].includes(wd.status)) {
      currentStatus = 'failed';
      currentError = wd.error_reason || `Fystack payout ended in status ${wd.status}`;
      await db
        .update(payments)
        .set({ status: 'failed', errorMessage: currentError, updatedAt: new Date() })
        .where(eq(payments.id, row.id));
    }
  }

  const decimals = getCurrencyDecimals(row.currency);
  return {
    id: row.id,
    billToken: row.billToken,
    billTitle: row.billTitle,
    merchantName: row.merchantName,
    merchantAddress: row.merchantAddress,
    currency: row.currency,
    amountMinor: row.amountMinor.toString(),
    amountFormatted: formatMinorUnits(row.amountMinor, decimals),
    usdcAmount: row.usdcAmount,
    payerName: row.payerName,
    payerAddress: row.payerAddress,
    memo: row.memo,
    status: currentStatus,
    txHash: row.txHash,
    depositExplorerUrl: row.txHash ? stellarExpertTestnetTxUrl(row.txHash) : null,
    orderId: currentOrderId,
    payoutTxHash: currentPayoutTxHash,
    payoutExplorerUrl: currentPayoutTxHash ? stellarExpertTestnetTxUrl(currentPayoutTxHash) : null,
    fystackWithdrawalStatus,
    errorMessage: currentError,
    expiresAt: row.expiresAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
