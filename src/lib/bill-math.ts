import { formatMinorUnits, getCurrencyDecimals } from './money';

export const SUPPORTED_BILL_CURRENCIES = ['USD', 'VND', 'PHP'] as const;
export type SupportedBillCurrency = (typeof SUPPORTED_BILL_CURRENCIES)[number];

/** Minimum single payment share in Stellar USDC stroops (0.10 USDC = 1_000_000 stroops). */
export const MIN_SHARE_USDC_STROOPS = 1_000_000n;
/** Equivalent minimum in USD cents ($0.10 = 10 minor units). */
export const MIN_SHARE_MINOR_UNITS = 10n;

const STELLAR_DECIMALS = 7;
const VND_PER_USDC_INT = 25_400n;
// 57.20 PHP per 1 USDC -> 5720 PHP minor units (centavos) per 1 USDC
const PHP_MINOR_PER_USDC = 5_720n;

export interface PaymentSummaryRow {
  status: string;
  amountMinor: bigint;
  expiresAt: Date;
}

export interface BillReservationSummary {
  completedMinor: bigint;
  pendingOutcomeMinor: bigint;
  activeReservedMinor: bigint;
  committedMinor: bigint;
  remainingMinor: bigint;
  percentCompleted: number;
  percentCommitted: number;
}

/**
 * Converts local bill minor units (USD cents, VND dong, or PHP centavos) into exact
 * 7-decimal Stellar USDC stroops without floating-point arithmetic.
 */
export function billMinorToUsdcStroops(amountMinor: bigint, currency: string): bigint {
  if (amountMinor <= 0n) {
    throw new Error('Bill share amount must be positive');
  }
  const upper = currency.trim().toUpperCase();

  if (upper === 'USD') {
    const decimals = getCurrencyDecimals('USD');
    const scale = 10n ** BigInt(STELLAR_DECIMALS - decimals);
    return amountMinor * scale;
  }

  if (upper === 'VND') {
    return (amountMinor * 10_000_000n) / VND_PER_USDC_INT;
  }

  if (upper === 'PHP') {
    return (amountMinor * 10_000_000n) / PHP_MINOR_PER_USDC;
  }

  throw new Error(`Unsupported currency "${currency}". Supported currencies: USD, VND, PHP.`);
}

export function billMinorToUsdcString(amountMinor: bigint, currency: string): string {
  return formatMinorUnits(billMinorToUsdcStroops(amountMinor, currency), STELLAR_DECIMALS);
}

/**
 * Computes completed, active-reserved, and remaining minor units from payment rows.
 * Reservations with a submitted transaction stay locked while their outcome is unknown,
 * even after `expiresAt`, preventing double-payment races.
 */
export function summarizeBillPayments(
  totalMinor: bigint,
  rows: readonly PaymentSummaryRow[],
  now: Date = new Date(),
): BillReservationSummary {
  let completedMinor = 0n;
  let pendingOutcomeMinor = 0n;
  let activeReservedMinor = 0n;

  for (const row of rows) {
    if (row.amountMinor <= 0n) continue;
    if (row.status === 'completed') {
      completedMinor += row.amountMinor;
    } else if (row.status === 'submitted' || row.status === 'processing') {
      pendingOutcomeMinor += row.amountMinor;
    } else if (
      (row.status === 'reserved' || row.status === 'awaiting_signature') &&
      row.expiresAt.getTime() > now.getTime()
    ) {
      activeReservedMinor += row.amountMinor;
    }
  }

  const committedMinor = completedMinor + pendingOutcomeMinor + activeReservedMinor;
  const remainingMinor = totalMinor > committedMinor ? totalMinor - committedMinor : 0n;

  const percentCompleted =
    totalMinor > 0n
      ? Math.min(100, Number((completedMinor * 10_000n) / totalMinor) / 100)
      : 0;
  const percentCommitted =
    totalMinor > 0n
      ? Math.min(100, Number((committedMinor * 10_000n) / totalMinor) / 100)
      : 0;

  return {
    completedMinor,
    pendingOutcomeMinor,
    activeReservedMinor,
    committedMinor,
    remainingMinor,
    percentCompleted,
    percentCommitted,
  };
}

/**
 * Validates that a share request fits inside remaining minor units, respects the per-order
 * minimum, and does not strand a sub-minimum dust remainder unless paying the entire balance.
 */
export function validateShareReservationAmount(params: {
  shareMinor: bigint;
  remainingMinor: bigint;
  currency: string;
}): void {
  const { shareMinor, remainingMinor, currency } = params;
  if (remainingMinor <= 0n) {
    throw new Error('This bill has already been fully funded or reserved.');
  }
  if (shareMinor <= 0n) {
    throw new Error('Share amount must be greater than zero.');
  }
  if (shareMinor > remainingMinor) {
    throw new Error(
      `Requested share exceeds remaining balance (${formatMinorUnits(remainingMinor, getCurrencyDecimals(currency))} ${currency} left).`,
    );
  }

  const usdcStroops = billMinorToUsdcStroops(shareMinor, currency);
  const remainingAfter = remainingMinor - shareMinor;

  // Enforce per-order minimum unless remaining itself was below minimum and user pays all of it
  if (usdcStroops < MIN_SHARE_USDC_STROOPS && shareMinor !== remainingMinor) {
    throw new Error(
      `Minimum share per payment is ${formatMinorUnits(MIN_SHARE_USDC_STROOPS, STELLAR_DECIMALS, true)} USDC.`,
    );
  }

  if (remainingAfter > 0n) {
    const remainingAfterStroops = billMinorToUsdcStroops(remainingAfter, currency);
    if (remainingAfterStroops < MIN_SHARE_USDC_STROOPS) {
      throw new Error(
        `Paying this amount would leave less than ${formatMinorUnits(MIN_SHARE_USDC_STROOPS, STELLAR_DECIMALS, true)} USDC remaining; please pay the full remaining amount instead.`,
      );
    }
  }
}

/** Splits `totalMinor` into `shareCount` rounded minor-unit shares summing exactly to `totalMinor`. */
export function splitTotalMinorEvenly(totalMinor: bigint, shareCount: number): bigint[] {
  if (!Number.isInteger(shareCount) || shareCount <= 0) {
    throw new Error('Share count must be a positive integer');
  }
  const n = BigInt(shareCount);
  const base = totalMinor / n;
  const remainder = totalMinor % n;
  const out: bigint[] = [];
  for (let i = 0n; i < n; i += 1n) {
    out.push(base + (i < remainder ? 1n : 0n));
  }
  return out;
}
