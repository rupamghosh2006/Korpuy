import { VERIFIED_DEMO_STELLAR_ADDRESS, type SupportedCurrency } from './mock';

export interface ParsedQrPayload {
  rawText: string;
  format: 'emvco' | 'stellar_sep0007' | 'korpuy' | 'unknown';
  merchantName: string;
  city: string;
  country: string;
  currency: SupportedCurrency;
  stellarAddress: string;
  hasFixedAmount: boolean;
  fixedAmount?: string | undefined;
  bankName?: string | undefined;
}

const COUNTRY_CURRENCY_MAP: Record<string, { currency: SupportedCurrency; defaultCity: string }> = {
  VN: { currency: 'VND', defaultCity: 'Hanoi, Vietnam' },
  PH: { currency: 'PHP', defaultCity: 'Manila, Philippines' },
  TR: { currency: 'TRY', defaultCity: 'Istanbul, Turkey' },
  US: { currency: 'USD', defaultCity: 'San Mateo, US' },
};

function parseEmvTlv(raw: string): Map<string, string> {
  const tags = new Map<string, string>();
  let idx = 0;
  while (idx + 4 <= raw.length) {
    const tag = raw.slice(idx, idx + 2);
    const lenStr = raw.slice(idx + 2, idx + 4);
    const len = Number(lenStr);
    if (!/^\d{2}$/.test(tag) || !Number.isInteger(len) || len < 0 || idx + 4 + len > raw.length) {
      break;
    }
    tags.set(tag, raw.slice(idx + 4, idx + 4 + len));
    idx += 4 + len;
  }
  return tags;
}

export function parsePaymentQrLocally(rawText: string): ParsedQrPayload {
  const trimmed = rawText.trim();

  // 1. EMVCo QR (VietQR, QR Ph, PIX) starts with Payload Format Indicator "000201"
  if (trimmed.startsWith('000201') && trimmed.length >= 24) {
    const tlv = parseEmvTlv(trimmed);
    const country = (tlv.get('58') || 'VN').toUpperCase();
    const numericCur = tlv.get('53');
    const fixedAmt = tlv.get('54')?.trim();
    const merchantRaw = tlv.get('59')?.trim();
    const cityRaw = tlv.get('60')?.trim();

    let currency: SupportedCurrency = COUNTRY_CURRENCY_MAP[country]?.currency ?? 'VND';
    if (numericCur === '704') currency = 'VND';
    else if (numericCur === '608') currency = 'PHP';
    else if (numericCur === '949') currency = 'TRY';
    else if (numericCur === '840') currency = 'USD';

    const defaultCity = COUNTRY_CURRENCY_MAP[country]?.defaultCity ?? 'Hanoi, Vietnam';
    const city = cityRaw ? `${cityRaw}, ${country}` : defaultCity;
    const merchantName =
      merchantRaw ||
      (country === 'PH' ? 'Manila Family Pharmacy' : 'Hanoi Family Clinic');

    return {
      rawText: trimmed,
      format: 'emvco',
      merchantName,
      city,
      country,
      currency,
      stellarAddress: VERIFIED_DEMO_STELLAR_ADDRESS,
      hasFixedAmount: Boolean(fixedAmt && Number(fixedAmt) > 0),
      ...(fixedAmt ? { fixedAmount: fixedAmt } : {}),
    };
  }

  // 2. SEP-0007 web+stellar: or korpuy:// URI
  if (
    trimmed.toLowerCase().startsWith('web+stellar:') ||
    trimmed.toLowerCase().startsWith('korpuy://')
  ) {
    try {
      const normalized = trimmed
        .replace(/^[a-z0-9+.-]+:\/\//i, 'https://korpuy.invalid/')
        .replace(/^web\+stellar:/i, 'https://stellar.invalid/');
      const u = new URL(normalized);
      const amountParam = u.searchParams.get('amount')?.trim();
      const nameParam = u.searchParams.get('name')?.trim();
      const cityParam = u.searchParams.get('city')?.trim();
      const curParam = u.searchParams.get('currency')?.trim().toUpperCase() as
        | SupportedCurrency
        | undefined;
      const destParam =
        u.searchParams.get('dest')?.trim() || u.searchParams.get('destination')?.trim();

      const currency: SupportedCurrency =
        curParam && ['USD', 'VND', 'PHP', 'TRY'].includes(curParam) ? curParam : 'USD';
      const country = currency === 'VND' ? 'VN' : currency === 'PHP' ? 'PH' : 'US';

      return {
        rawText: trimmed,
        format: trimmed.toLowerCase().startsWith('web+stellar:') ? 'stellar_sep0007' : 'korpuy',
        merchantName: nameParam || 'San Mateo Community Clinic',
        city: cityParam || COUNTRY_CURRENCY_MAP[country]?.defaultCity || 'San Mateo, US',
        country,
        currency,
        stellarAddress:
          destParam && /^G[A-Z2-7]{55}$/.test(destParam)
            ? destParam
            : VERIFIED_DEMO_STELLAR_ADDRESS,
        hasFixedAmount: Boolean(amountParam && Number(amountParam) > 0),
        ...(amountParam ? { fixedAmount: amountParam } : {}),
      };
    } catch {
      // Fall through
    }
  }

  // 3. Plain text / raw Stellar address
  const gMatch = trimmed.match(/\b(G[A-Z2-7]{55})\b/);
  const hasFixed = /\bamount\s*[=:]\s*\d+/i.test(trimmed);

  return {
    rawText: trimmed,
    format: 'unknown',
    merchantName: 'San Mateo Community Clinic',
    city: 'San Mateo, US',
    country: 'US',
    currency: 'USD',
    stellarAddress: gMatch?.[1] ?? VERIFIED_DEMO_STELLAR_ADDRESS,
    hasFixedAmount: hasFixed,
  };
}
