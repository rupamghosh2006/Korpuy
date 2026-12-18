/**
 * Integer-based money math helpers. Never uses floating point for currency amounts.
 */

const CURRENCY_DECIMALS: Readonly<Record<string, number>> = {
  VND: 0,
  IDR: 0,
  BRL: 2,
  PHP: 2,
  THB: 2,
  ARS: 2,
  PEN: 2,
  COP: 2,
  USD: 2,
  USDC: 7,
  XLM: 7,
};

/**
 * Returns decimal places for a supported currency code. Defaults to 2 if unknown.
 */
export function getCurrencyDecimals(currency: string): number {
  const upper = currency.trim().toUpperCase();
  return CURRENCY_DECIMALS[upper] ?? 2;
}

/**
 * Parses a decimal string (e.g. "10.2500000" or "125000") into integer minor units using BigInt.
 * Rejects scientific notation, negative values (unless allowZero), or excess precision.
 */
export function parseDecimalToMinorUnits(rawValue: string, decimals: number): bigint {
  const value = rawValue.trim();
  if (!/^\d+(\.\d+)?$/.test(value)) {
    throw new Error(`Invalid decimal money string: "${rawValue}"`);
  }
  const parts = value.split('.');
  const whole = parts[0] ?? '0';
  const frac = parts[1] ?? '';

  if (frac.length > decimals) {
    const excess = frac.slice(decimals);
    if (!/^0*$/.test(excess)) {
      throw new Error(
        `Amount "${rawValue}" has ${frac.length} decimal places, exceeding max ${decimals}`,
      );
    }
  }

  const paddedFrac = (frac + '0'.repeat(decimals)).slice(0, decimals);
  return BigInt(whole + paddedFrac);
}

/**
 * Formats integer minor units as an exact decimal string without floating-point rounding.
 */
export function formatMinorUnits(minorUnits: bigint, decimals: number, trimTrailingZeros = false): string {
  if (minorUnits < 0n) {
    throw new Error(`Minor units cannot be negative: ${minorUnits.toString()}`);
  }
  if (decimals === 0) {
    return minorUnits.toString();
  }
  const str = minorUnits.toString().padStart(decimals + 1, '0');
  const whole = str.slice(0, -decimals);
  let frac = str.slice(-decimals);
  if (trimTrailingZeros) {
    frac = frac.replace(/0+$/, '');
    return frac.length > 0 ? `${whole}.${frac}` : whole;
  }
  return `${whole}.${frac}`;
}

/**
 * Converts integer fiat minor units to a finite JSON number for Gaian API endpoints
 * that require major currency units (e.g. 250000 VND -> 250000, 2550 BRL centavos -> 25.5).
 */
export function minorUnitsToMajorNumber(minorUnits: bigint, decimals: number): number {
  const formatted = formatMinorUnits(minorUnits, decimals, true);
  const num = Number(formatted);
  if (!Number.isFinite(num) || num <= 0) {
    throw new Error(`Invalid major amount derived from minor units ${minorUnits.toString()}`);
  }
  return num;
}

/**
 * Converts a major-unit number or numeric string from Gaian into integer minor units.
 */
export function majorAmountToMinorUnits(amount: number | string, currency: string): bigint {
  const decimals = getCurrencyDecimals(currency);
  const str = typeof amount === 'number' ? amount.toFixed(decimals) : amount;
  return parseDecimalToMinorUnits(str, decimals);
}
